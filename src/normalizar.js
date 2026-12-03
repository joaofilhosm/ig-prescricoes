// Converte a transcricao de um carrossel no schema de quadro do PlantaoN.
// A visao so faz OCR; toda a estrutura vem daqui (parse deterministico).

import { AREAS, PESO_AREA, CHAVE_PEDIATRICA, ESPECIALIDADES } from './areas.js';
import { norm, slug, titulo as caixaTitulo } from './util.js';
import { acharTitulo } from './detectar.js';

const SEPARADOR = '------------';

export function limparRx(texto) {
  let t = String(texto || '').replace(/\r\n/g, '\n');
  t = t.replace(/^(\s*)(\d{1,2})\)\s*/gm, '$1$2. ');
  t = t.replace(/^(\s*)(\d{1,2})\.\s*/gm, '$1$2. ');
  t = t.replace(/-{3,}/g, SEPARADOR);
  t = t.replace(/_ {3,}/g, SEPARADOR);
  t = t.replace(/\n{3,}/g, '\n\n');
  return t.trim();
}

export function classificar(titulo, medicamentos, conteudo, especialidade) {
  const t = norm(titulo);
  const m = norm((medicamentos || []).join(' '));
  const c = norm(conteudo);
  const fonte = norm(especialidade);
  if (fonte.includes('psiquiatr')) return 'Psiquiatria';
  if (fonte.includes('pediatr') || fonte.includes('infancia') || fonte.includes('adolescenc')) return 'Pediatria';
  const scores = {};
  for (const [nome, chaves] of AREAS) {
    let pontos = 0;
    for (const k of chaves) {
      const chave = k.trim();
      if (!chave) continue;
      if (t.includes(chave)) pontos += 3;
      if (m.includes(chave)) pontos += 2;
      if (c.includes(chave)) pontos += 1;
    }
    if (pontos) scores[nome] = pontos * (PESO_AREA[nome] || 1);
  }
  const lista = Object.entries(scores);
  if (!lista.length) return 'Posto de saúde — crônicos e rotina';
  return lista.sort((a, b) => b[1] - a[1])[0][0];
}

export function ehPediatrico(titulo, conteudo, especialidade) {
  const fonte = norm(especialidade);
  if (fonte.includes('pediatr') || fonte.includes('infancia') || fonte.includes('adolescenc')) return true;
  const t = norm(titulo);
  const c = norm(conteudo);
  for (const k of CHAVE_PEDIATRICA) {
    if (t.includes(k)) return true;
  }
  for (const k of CHAVE_PEDIATRICA.slice(0, 10)) {
    if (c.slice(0, 600).includes(k)) return true;
  }
  return false;
}

function separarNomeQtd(texto) {
  const t = String(texto || '').trim();
  const m = t.match(/^(.+?)\s*(?:[.\u2026]\s*){3,}(\S.*)$/) || t.match(/^(.+?)\s{4,}(\S.*)$/);
  if (m) return { nome: m[1].trim(), qtd: m[2].trim() };
  return { nome: t, qtd: '' };
}

function parseItens(linhas) {
  const itens = [];
  let atual = null;
  let dentro = false;
  for (const bruto of linhas) {
    const l = String(bruto || '').trim();
    if (!l) continue;
    if (/^rp\s*\/?$/i.test(l)) { dentro = true; continue; }
    if (!dentro) continue;
    if (/^aten[cç][aã]o\b/i.test(l)) break;
    const num = l.match(/^(\d{1,2})[.)]\s+(.*)$/);
    if (num) {
      const { nome, qtd } = separarNomeQtd(num[2]);
      atual = { ordem: Number(num[1]), nome, qtd, posologia: [] };
      itens.push(atual);
      continue;
    }
    if (!atual) continue;
    const sig = l.match(/^sig\.?:?\s*(.*)$/i);
    atual.posologia.push(sig ? sig[1].trim() : l);
  }
  return itens;
}

function valorAposRotulo(linhas, reRotulo, limites) {
  for (let i = 0; i < linhas.length; i++) {
    const m = linhas[i].match(reRotulo);
    if (!m) continue;
    const resto = (m[1] || '').trim();
    if (resto) return { valor: resto, indice: i };
    const partes = [];
    for (let j = i + 1; j < linhas.length; j++) {
      const prox = linhas[j];
      if (limites.some((re) => re.test(prox))) break;
      partes.push(prox);
    }
    return { valor: partes.join(' ').replace(/\s+/g, ' ').trim(), indice: i };
  }
  return { valor: '', indice: -1 };
}

const LIMITE_CAMPO = [/^rp\s*\/?$/i, /^aten[cç][aã]o\b/i, /^@/i, /^comente\b/i, /^baseado\s+em\b/i];
const LIMITE_CASO = [/^rp\s*\/?$/i, /^aten[cç][aã]o\b/i, /^@/i, /^comente\b/i];

function acharEspecialidade(linhas) {
  for (const l of linhas) {
    const selo = l.match(/receitu[aá]rio\s*[.·•]\s*(.+)$/i);
    if (selo) {
      const cand = selo[1].trim();
      const achado = ESPECIALIDADES.find((e) => norm(cand).includes(e));
      if (achado) return caixaTitulo(achado);
    }
  }
  for (const l of linhas) {
    const achado = ESPECIALIDADES.find((e) => norm(l) === e);
    if (achado) return caixaTitulo(achado);
  }
  return '';
}

function acharCategoria(linhas) {
  for (const l of linhas) {
    const m = l.match(/[.·•]\s*(Prescri[cç][aã]o|Conduta|Orienta[cç][aã]o)\s*$/i);
    if (m) return caixaTitulo(m[1]);
  }
  return 'Prescrição';
}

function acharSelo(linhas) {
  for (const l of linhas) {
    const m = l.match(/^\s*(VO|IV|IM|SC|EV|ORAL|TOP|INAL|RET|VO\s*[.·•].*)\s*$/i);
    if (m && l === l.toUpperCase()) return l.trim();
  }
  return '';
}

// Extrai os campos do carrossel a partir do OCR (linhas por slide).
export function extrairPost(slides) {
  const blocos = (slides || []).map((s) => ({
    n: s.n,
    linhas: (s.linhas || []).map((l) => String(l || '').trim()).filter(Boolean),
  }));
  const todas = blocos.flatMap((b) => b.linhas);
  const slideRp = blocos.find((b) => b.linhas.some((l) => /^rp\s*\/?$/i.test(l)));
  const linhasRp = slideRp ? slideRp.linhas : [];
  const tituloBruto = acharTitulo(blocos);
  const antecedentes = valorAposRotulo(todas, /^antecedente\b[:\s]*(.*)$/i, LIMITE_CAMPO).valor;
  const idadePeso = valorAposRotulo(todas, /^idade\s*[.·•]?\s*peso\b[:\s]*(.*)$/i, LIMITE_CAMPO).valor;
  const casoClinico = valorAposRotulo(todas, /^caso\s+cl[ií]nico\b[:\s]*(.*)$/i, LIMITE_CASO).valor;
  const atencao = valorAposRotulo(todas, /^aten[cç][aã]o\b[:\s]*(.*)$/i, [/^@/i, /^comente\b/i]).valor;
  const base = valorAposRotulo(todas, /^baseado\s+em\b[:\s]*(.*)$/i, LIMITE_CAMPO).valor;
  return {
    titulo: tituloBruto,
    especialidade: acharEspecialidade(todas),
    categoria: acharCategoria(todas),
    selo: acharSelo(linhasRp),
    antecedentes,
    idadePeso,
    casoClinico,
    atencao,
    base,
    itens: parseItens(linhasRp),
  };
}

// Monta o texto da receita no formato do PlantaoN:
// "1. NOME ------------ QTD" + linha de posologia.
export function montarRx(itens) {
  const linhas = [];
  for (const it of itens) {
    let linha = it.ordem + '. ' + it.nome;
    if (it.qtd) linha += ' ' + SEPARADOR + ' ' + it.qtd;
    linhas.push(linha);
    const pos = (it.posologia || []).filter(Boolean).join(' ');
    if (pos) linhas.push('Sig.: ' + pos);
  }
  return limparRx(linhas.join('\n'));
}

export function normalizarPost(ext, meta) {
  const tituloQuadro = caixaTitulo(ext.titulo);
  const conteudo = [ext.antecedentes, ext.idadePeso, ext.casoClinico, ext.atencao, ext.base]
    .filter(Boolean).join(' ');
  const meds = ext.itens.map((i) => i.nome);
  const areaBruta = classificar(tituloQuadro, meds, conteudo, ext.especialidade);
  const ped = ehPediatrico(tituloQuadro, conteudo, ext.especialidade);
  // Regra do projeto: item pediatrico sempre vive na area Pediatria.
  const area = ped ? 'Pediatria' : areaBruta;
  const ps = [];
  const rx = montarRx(ext.itens);
  if (rx) {
    const tituloBloco = [ext.especialidade, ext.selo].filter(Boolean).join(' · ');
    ps.push({ n: tituloBloco || 'Prescrição', rx });
  }
  const or = [];
  if (ext.atencao) or.push({ n: 'ATENÇÃO', rx: limparRx(ext.atencao) });
  const tags = [ext.especialidade, tituloQuadro, ...meds, ext.antecedentes]
    .filter(Boolean).join(' ');
  const idBase = slug(tituloQuadro || ext.especialidade || 'quadro');
  return {
    id: idBase,
    q: tituloQuadro,
    area,
    tags,
    pop: '',
    ps,
    alta: [],
    ev: [],
    or,
    ped,
    tipo: 'prescricao',
    fonte: meta.fonte || (meta.autor ? 'Instagram @' + meta.autor : 'Instagram'),
    doc: 'Prescrição (Instagram)',
    n_fontes: 1,
    // proveniencia (nao quebra o renderer do PlantaoN)
    especialidade: ext.especialidade,
    antecedentes: ext.antecedentes,
    idadePeso: ext.idadePeso,
    casoClinico: ext.casoClinico,
    base: ext.base,
    origem: meta.permalink || '',
    autor: meta.autor || '',
    data: meta.data || '',
  };
}
