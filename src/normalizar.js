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

// Quantidade de packaging ou periodicidade no fim da linha do item.
// O OCR costuma perder o pontilhado, entao a separacao tambem e feita pelo texto.
const RE_QUANTIDADE = /(?:#\d+\s+)?(?:frascos?|caixas?|comprimidos?|c[aá]psulas?|saches?|ampolas?|blisters?|unidades?)\b|(?:semanal|diar[ií]ri[oa]?|diariamente|[aà]\s+noite|a\s+cada\s+\d+\s+horas?|por\s+\d+\s+dias?|em\s+\d+\s+dias?|na\s+consulta|no\s+retorno|em\s+observa[cç][aã]o)\b/gi;

function separarNomeQtd(texto) {
  const t = String(texto || '').trim();
  const m = t.match(/^(.+?)\s*(?:[.\u2026]\s*){3,}(\S.*)$/) || t.match(/^(.+?)\s{4,}(\S.*)$/);
  if (m) return { nome: m[1].trim(), qtd: m[2].trim() };
  // sem pontilhado: pega a ultima ocorrencia de quantidade/frequencia
  RE_QUANTIDADE.lastIndex = 0;
  let ultimo = null;
  let achado;
  while ((achado = RE_QUANTIDADE.exec(t)) !== null) ultimo = achado;
  if (ultimo && ultimo.index > 3) {
    const nome = t.slice(0, ultimo.index).replace(/[.\u2026\s]+$/, '').trim();
    const qtd = t.slice(ultimo.index).trim();
    if (nome) return { nome, qtd };
  }
  return { nome: t, qtd: '' };
}

function parseItens(linhas) {
  const itens = [];
  let atual = null;
  let dentro = false;
  for (const bruto of linhas) {
    let l = String(bruto || '').trim();
    if (!l) continue;
    // o OCR costuma colar o marcador "Rp/" na mesma linha do selo
    if (/^rp\s*\/?\b/i.test(l)) {
      dentro = true;
      l = l.replace(/^rp\s*\/?\s*/i, '').trim();
      if (!l) continue;
    }
    if (!dentro) continue;
    if (/^aten[cç][aã]o\b/i.test(l)) break;
    if (/^baseado\s+em\b/i.test(l) || /assinatura\s+e\s+carimbo/i.test(l)) break;
    if (/^por\s+que\s+esta\s+conduta\b/i.test(l)) break;
    if (/^orienta[cç][aã]o(?:es)?\s+ao\s+paciente\b/i.test(l)) break;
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

function valorAposRotulo(linhas, reRotulo, limites, continua) {
  for (let i = 0; i < linhas.length; i++) {
    const m = linhas[i].match(reRotulo);
    if (!m) continue;
    const resto = (m[1] || '').trim();
    if (resto && !continua) return { valor: resto, indice: i };
    const partes = resto ? [resto] : [];
    for (let j = i + 1; j < linhas.length; j++) {
      const prox = linhas[j];
      if (limites.some((re) => re.test(prox))) break;
      partes.push(prox);
    }
    return { valor: partes.join(' ').replace(/\s+/g, ' ').trim(), indice: i };
  }
  return { valor: '', indice: -1 };
}

const LIMITE_ANTECEDENTE = [/^idade\b/i, /^caso\s+cl/i, /^rp\b/i, /^baseado\s+em/i, /^aten[cç][aã]o/i, /^orienta/i];
const LIMITE_IDADE = [/^caso\s+cl/i, /^rp\b/i, /^baseado\s+em/i, /^aten[cç][aã]o/i, /^orienta/i];
const LIMITE_CAMPO = [/^rp\b/i, /^aten[cç][aã]o\b/i, /^@/i, /^comente\b/i, /^baseado\s+em\b/i, /assinatura\s+e\s+carimbo/i];
const LIMITE_CASO = [/^rp\b/i, /^aten[cç][aã]o\b/i, /^@/i, /^comente\b/i];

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

function cortarAntes(texto, re) {
  const t = String(texto || '');
  const m = t.match(re);
  return (m ? t.slice(0, m.index) : t).trim();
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
    const limpo = String(l || '').replace(/^rp\s*\/?\s*/i, '').trim();
    const m = limpo.match(/^(VO|IV|IM|SC|EV|ORAL|TOP|INAL|RET)(?:\s*[.·•]\s*[A-ZÀ-Ú0-9 ]+)?$/i);
    if (m && limpo === limpo.toUpperCase()) return limpo;
  }
  return '';
}

// O OCR pode devolver entidades HTML escapadas ("INF&#226;NCIA").
export function decodificarEntidades(s) {
  return String(s || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

// Um slide do carrossel = uma prescricao (o molde traz caso clinico, receita,
// atencao e assinatura na mesma imagem).
export function extrairPrescricoes(slides) {
  const saida = [];
  for (const s of slides || []) {
    const linhas = (s.linhas || []).map((l) => decodificarEntidades(l).trim()).filter(Boolean);
    if (!linhas.some((l) => /^rp\s*\/?\b/i.test(l))) continue;
    const ext = extrairPost({ n: s.n, linhas });
    if (ext.itens.length) saida.push(ext);
  }
  return saida;
}

// Extrai os campos do carrossel a partir do OCR (linhas por slide).
// Os itens de receita vem estruturados da visao; se nao vierem, caem no parse das linhas.
export function extrairPost(blocoOuSlides) {
  const entrada = Array.isArray(blocoOuSlides) ? blocoOuSlides : [blocoOuSlides];
  const blocos = entrada.map((s) => ({
    n: s.n,
    linhas: (s.linhas || []).map((l) => decodificarEntidades(l).trim()).filter(Boolean),
    itens: s.itens || [],
  }));
  const todas = blocos.flatMap((b) => b.linhas);
  const slideRp = blocos.find((b) => b.linhas.some((l) => /^rp\b/i.test(l)));
  const linhasRp = slideRp ? slideRp.linhas : [];
  const tituloBruto = acharTitulo(blocos);
  // o rotulo pode vir na propria linha (MiniMax) ou colado no valor (Gemini)
  const antecedentes = cortarAntesDeIdade(
    valorAposRotulo(todas, /^antecedente\b[:\s]*(.*)$/i, LIMITE_ANTECEDENTE, true).valor,
  );
  const idadePeso = valorAposRotulo(
    todas, /\bidade\s*[.·•]?\s*peso\b[:\s]*(.*)$/i, LIMITE_IDADE, true,
  ).valor;
  const casoClinico = valorAposRotulo(todas, /^caso\s+cl[ií]nico\b[:\s]*(.*)$/i, LIMITE_CASO).valor;
  const atencao = valorAposRotulo(
    todas, /^aten[cç][aã]o\b[:\s]*(.*)$/i, [/^@/i, /^comente\b/i], true,
  ).valor;
  const orientacoes = valorAposRotulo(
    todas, /^orienta[cç][aã]o(?:es)?\s+ao\s+paciente\b[:\s]*(.*)$/i,
    [/^@/i, /^comente\b/i, /^rp\b/i, /^aten[cç][aã]o\b/i], true,
  ).valor;
  const base = cortarAntes(
    valorAposRotulo(todas, /^baseado\s+em\b[:\s]*(.*)$/i, LIMITE_CAMPO).valor,
    /\s+(ASSINATURA\s+E\s+CARIMBO|ATEN[CÇ][AÃ]O|@)/i,
  );
  const estruturados = blocos.flatMap((b) => b.itens)
    .filter((i) => i && String(i.nome || '').trim())
    .map((i, k) => ({
      ordem: k + 1,
      nome: String(i.nome || '').replace(/^\s*\d{1,2}[.)]\s*/, '').trim(),
      qtd: String(i.qtd || i.quantidade || '').trim(),
      posologia: Array.isArray(i.posologia)
        ? i.posologia.map((p) => String(p).trim()).filter(Boolean)
        : (String(i.posologia || '').trim() ? [String(i.posologia).trim()] : []),
    }));
  const dasLinhas = parseItens(linhasRp);
  return {
    slide: blocos[0] ? blocos[0].n : 1,
    titulo: tituloBruto,
    especialidade: acharEspecialidade(todas),
    categoria: acharCategoria(todas),
    selo: acharSelo(linhasRp),
    antecedentes,
    idadePeso,
    casoClinico,
    atencao,
    orientacoes,
    base,
    // as linhas mandam: a saida estruturada do modelo entra so como reserva
    itens: dasLinhas.length ? dasLinhas : estruturados,
    ocr: todas,
  };
}

// O OCR costuma colar o rotulo de idade/peso na mesma linha do antecedente.
function cortarAntesDeIdade(texto) {
  const t = String(texto || '');
  const i = t.search(/\bidade\s*[.·•]?\s*peso\b/i);
  return (i > 0 ? t.slice(0, i) : t).trim();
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
  // titulos de post ("Combo 5 em 1 · apostila 2 de 5") chegam com o separador virado em ponto
  const tituloLimpo = String(ext.titulo || '').replace(/\\s+[.·]\\s+/g, ' · ').replace(/\\s*·\\s*$/, '').trim();
  const tituloQuadro = caixaTitulo(tituloLimpo);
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
  if (ext.orientacoes) or.push({ n: 'Orientações ao paciente', rx: limparRx(ext.orientacoes) });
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
    ocr: meta.ocr || [],
  };
}
