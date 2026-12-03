// Controle de qualidade do catalogo (porta das regras do scripts/qa_dados.py do PlantaoN).
// Regra do projeto: nenhum achado obrigatorio antes de publicar.

import { AREAS_CANONICAS } from './config.js';
import { norm } from './util.js';

const SEPARADOR = '------------';

export function validar(indice, quadros) {
  const problemas = [];
  const problema = (categoria, detalhe, total = 1) => problemas.push({ categoria, detalhe, total });
  const detalhePorId = new Map((quadros || []).map((q) => [q.id, q]));

  // 1. ids unicos
  const vistos = new Map();
  for (const i of indice || []) {
    vistos.set(i.id, (vistos.get(i.id) || 0) + 1);
  }
  const duplicados = [...vistos.entries()].filter(([, n]) => n > 1).map(([id]) => id);
  if (duplicados.length) problema('ids duplicados no indice', duplicados.slice(0, 8), duplicados.length);

  // 2. todo item do indice tem detalhe
  const semDetalhe = (indice || []).filter((i) => !detalhePorId.has(i.id)).map((i) => i.id);
  if (semDetalhe.length) problema('ids sem detalhe', semDetalhe.slice(0, 8), semDetalhe.length);

  // 3. areas canonicas
  for (const i of indice || []) {
    if (!AREAS_CANONICAS.includes(i.area)) {
      problema('area fora da taxonomia', i.area, 1);
    }
  }

  // 4. conteudo minimo
  const vazios = [];
  for (const i of indice || []) {
    const d = detalhePorId.get(i.id);
    if (!d) continue;
    const texto = [].concat(d.ps || [], d.alta || [], d.ev || [], d.or || [])
      .map((b) => b.rx || '').join('');
    if (texto.trim().length < 20) vazios.push(i.q);
  }
  if (vazios.length) problema('itens com conteudo curto ou vazio', vazios.slice(0, 8), vazios.length);

  // 5. numeracao com "1)" remanescente
  const rxTodos = [];
  for (const d of quadros || []) {
    for (const b of [].concat(d.ps || [], d.alta || [], d.ev || [], d.or || [])) {
      rxTodos.push([d.id, b.rx || '']);
    }
  }
  const parenteses = rxTodos.filter(([, t]) => /^\s*\d+\)\s/m.test(t)).map(([id]) => id);
  if (parenteses.length) {
    problema('numeracao com "1)" remanescente', [...new Set(parenteses)].slice(0, 6), parenteses.length);
  }

  // 6. separadores com 12 tracos
  const separadorFora = [];
  for (const [id, t] of rxTodos) {
    for (const run of t.match(/-{2,}/g) || []) {
      if (run.length !== 12) { separadorFora.push(id); break; }
    }
  }
  if (separadorFora.length) {
    problema('separadores com tamanho padrao diferente de 12', [...new Set(separadorFora)].slice(0, 6), separadorFora.length);
  }

  // 7. linha numerada com separador precisa virar pontilhado
  const malformadas = [];
  for (const [id, t] of rxTodos) {
    for (const l of t.split('\n')) {
      if (!/^\s*\d+\./.test(l)) continue;
      if (!/-{3,}/.test(l)) continue;
      if (!/^\s*\d+\.\s*(.+?)\s*-{3,}\s*(.+?)\s*$/.test(l)) malformadas.push(id + ': ' + l.slice(0, 60));
    }
  }
  if (malformadas.length) {
    problema('linhas com separador que nao viram pontilhado', malformadas.slice(0, 6), malformadas.length);
  }

  // 8. rotulo do bloco repetido no texto
  const dupRotulo = [];
  for (const d of quadros || []) {
    for (const b of d.ps || []) {
      const primeira = String(b.rx || '').split('\n')[0].trim().toUpperCase().replace(/:$/, '');
      const nome = String(b.n || '').trim().toUpperCase();
      if (primeira && primeira === nome) dupRotulo.push(d.id);
    }
  }
  if (dupRotulo.length) {
    problema('rotulo do bloco repetido no texto', [...new Set(dupRotulo)].slice(0, 6), dupRotulo.length);
  }

  // 9. token de dose apenas em item pediatrico
  for (const [id, t] of rxTodos) {
    if (!/\{\{c:/.test(t)) continue;
    const d = detalhePorId.get(id);
    if (d && !d.ped) problema('token de dose em item adulto', id, 1);
  }

  // 10. item pediatrico vive na area Pediatria
  for (const d of quadros || []) {
    if (d.ped && d.area !== 'Pediatria') {
      problema('item pediatrico fora da area Pediatria', d.q, 1);
    }
  }

  // 11. titulos repetidos na mesma area
  const titulos = new Map();
  for (const i of indice || []) {
    const chave = [norm(i.q), i.area, i.ped ? 'p' : 'a'].join('|');
    if (!titulos.has(chave)) titulos.set(chave, []);
    titulos.get(chave).push(i.id);
  }
  // repetidos no mesmo post (etapas de um protocolo) nao sao achado
  const origemDoPost = (id) => String(id || '').split('#slide-')[0];
  const repetidos = [...titulos.entries()]
    .filter(([, ids]) => ids.length > 1
      && new Set(ids.map(origemDoPost)).size > 1)
    .map(([k]) => k.split('|')[0]);
  if (repetidos.length) {
    problema('titulos repetidos na mesma area', repetidos.slice(0, 8), repetidos.length);
  }

  // 12. todo item precisa de receita e de proveniencia
  const semPrescricao = (quadros || []).filter((d) => !(d.ps || []).length).map((d) => d.id);
  if (semPrescricao.length) {
    problema('item sem bloco de prescricao', semPrescricao.slice(0, 8), semPrescricao.length);
  }
  const semFonte = (quadros || []).filter((d) => !d.fonte || !(d.origem || d.fonte)).map((d) => d.id);
  if (semFonte.length) {
    problema('item sem proveniencia', semFonte.slice(0, 8), semFonte.length);
  }

  // 13. anti-alucinacao: cada item da receita tem de existir no OCR do slide
  const digitos = (s) => norm(s).replace(/[^a-z0-9]+/g, '');
  const semRastro = [];
  for (const d of quadros || []) {
    if (!Array.isArray(d.ocr) || !d.ocr.length) continue;
    const alvo = digitos(d.ocr.join(' '));
    for (const b of d.ps || []) {
      for (const l of String(b.rx || '').split('\n')) {
        const m = l.match(/^\s*\d+\.\s*(.+?)\s*-{3,}\s*(.+?)\s*$/);
        if (!m) continue;
        const nome = digitos(m[1]);
        if (nome.length < 4) continue;
        if (!alvo.includes(nome)) semRastro.push(d.id + ': ' + m[1].slice(0, 40));
      }
    }
  }
  if (semRastro.length) {
    problema('item da receita sem rastro no OCR do slide', semRastro.slice(0, 6), semRastro.length);
  }

  return { ok: problemas.length === 0, problemas };
}
