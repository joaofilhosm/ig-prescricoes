// Utilitarios de texto: comparacao sem acento, slugs, titulos e datas.

export function norm(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function slug(s) {
  const base = String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'item';
}

const SIGLAS = new Set([
  'TCC', 'PHQ', 'GAD', 'CID', 'DSM', 'IMC', 'PA', 'DPOC', 'AVC', 'EPI', 'ECG', 'TC',
  'HIV', 'SIDA', 'RFOF', 'SUS', 'ME', 'TEP', 'DPOC', 'PSD', 'TOC', 'TSH', 'Bb', 'Hba',
]);

// Titulo em caixa de titulo preservando siglas conhecidas.
export function titulo(s) {
  const limpo = String(s ?? '').trim().replace(/\s+/g, ' ');
  if (!limpo) return '';
  return limpo
    .split(' ')
    .map((palavra, i) => {
      const p = palavra.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      if (!p) return palavra;
      if (SIGLAS.has(p.toUpperCase())) return p.toUpperCase();
      if (i === 0) return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
      return p.toLowerCase();
    })
    .join(' ');
}

export function hojeISO(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

export function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

export function dorme(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export function seguroJson(txt, padrao = null) {
  try {
    return JSON.parse(txt);
  } catch {
    return padrao;
  }
}
