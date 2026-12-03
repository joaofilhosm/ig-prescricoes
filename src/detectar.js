// Deteccao do padrao de prescricao (o "molde" do carrossel).
// O agente so transcreve o que bate com este roteiro; o resto do perfil e ignorado.

import { norm } from './util.js';

export const SINAIS = [
  { chave: 'rp', re: /^rp\s*\/?\s*$/i, peso: 3, rotulo: 'marcador Rp/' },
  { chave: 'assinatura', re: /assinatura\s+e\s+carimbo/i, peso: 3, rotulo: 'assinatura e carimbo' },
  { chave: 'antecedente', re: /^antecedente\b/i, peso: 2, rotulo: 'antecedente' },
  { chave: 'caso', re: /^caso\s+cl[ií]nico\b/i, peso: 2, rotulo: 'caso clínico' },
  { chave: 'baseado', re: /^baseado\s+em\b/i, peso: 2, rotulo: 'baseado em' },
  { chave: 'sig', re: /^sig\.?:/i, peso: 1, rotulo: 'posologia (Sig.)' },
  { chave: 'atencao', re: /^aten[cç][aã]o\b/i, peso: 1, rotulo: 'atencao' },
  { chave: 'idade', re: /^idade\s*[.·•]?\s*peso\b/i, peso: 1, rotulo: 'idade e peso' },
];

// Linhas de "chrome" do template: nunca sao titulo.
const CHROME = [
  /^assinatura\s+e\s+carimbo/i,
  /receitu[aá]rio/i,
  /^caso\s+cl[ií]nico\b/i,
  /^antecedente\b/i,
  /^idade\b/i,
  /^baseado\s+em\b/i,
  /^sig\.?:/i,
  /^aten[cç][aã]o\b/i,
  /^@/,
  /^comente\b/i,
  /^rp\s*\/?$/i,
];

export function ehChrome(linha) {
  return CHROME.some((re) => re.test(String(linha || '').trim()));
}

export function linhasDoPost(slides) {
  const out = [];
  for (const s of slides || []) {
    for (const l of s.linhas || []) {
      const t = String(l || '').trim();
      if (t) out.push({ slide: s.n, linha: t });
    }
  }
  return out;
}

export function detectarPadrao(slides) {
  const linhas = linhasDoPost(slides);
  const texto = linhas.map((l) => l.linha).join('\n');
  const sinais = [];
  let pontos = 0;
  const alvo = linhas.map((l) => l.linha);
  for (const s of SINAIS) {
    if (alvo.some((linha) => s.re.test(linha))) {
      sinais.push(s.rotulo);
      pontos += s.peso;
    }
  }
  const temRp = sinais.includes('marcador Rp/');
  const temEstrutura = sinais.includes('assinatura e carimbo')
    || sinais.includes('antecedente')
    || sinais.includes('caso clínico');
  const casa = temRp && temEstrutura && pontos >= 6;
  return { casa, pontos, sinais, linhas };
}

// Titulo do quadro: primeira linha em caixa alta que nao seja "chrome" do template.
export function acharTitulo(slides) {
  for (const s of slides || []) {
    for (const l of s.linhas || []) {
      const t = String(l || '').trim();
      if (t.length < 6 || t.length > 90) continue;
      if (ehChrome(t)) continue;
      // barra de categoria do template: "INFANCIA E ADOLESCENCIA · HUMOR"
      if (/^[\p{Lu}\s]+[·•]\s*[\p{Lu}\s]+$/u.test(t)) continue;
      if (/\d{1,2}\s*\/\s*\d{1,2}/.test(t)) continue;
      const letras = t.replace(/[^\p{L}]/gu, '');
      if (letras.length < 4) continue;
      if (letras !== letras.toUpperCase()) continue;
      return t;
    }
  }
  return '';
}
