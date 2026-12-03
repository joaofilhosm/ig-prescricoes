// Token do Meta (Graph API) com persistencia cifrada no repo do catalogo.
// O token nao vai para o repo em texto claro: fica cifrado com AES-256-GCM,
// chave derivada de um segredo que ja existe no ambiente (GITHUB_TOKEN).

import crypto from 'node:crypto';
import { ler, gravar } from './store/index.js';
import { config } from './config.js';

export const ARQUIVO = 'meta-token.json';

function chave(cfg = config()) {
  const base = cfg.githubToken || cfg.blobToken || cfg.cronSecret || 'ig-prescricoes';
  return crypto.createHash('sha256').update('ig-prescricoes:meta-token:' + base).digest();
}

export function cifrar(texto, cfg = config()) {
  const iv = crypto.randomBytes(12);
  const cif = crypto.createCipheriv('aes-256-gcm', chave(cfg), iv);
  const dados = Buffer.concat([cif.update(String(texto), 'utf8'), cif.final()]);
  return {
    iv: iv.toString('base64'),
    tag: cif.getAuthTag().toString('base64'),
    dados: dados.toString('base64'),
  };
}

export function decifrar(blob, cfg = config()) {
  try {
    const dec = crypto.createDecipheriv('aes-256-gcm', chave(cfg), Buffer.from(blob.iv, 'base64'));
    dec.setAuthTag(Buffer.from(blob.tag, 'base64'));
    return Buffer.concat([dec.update(Buffer.from(blob.dados, 'base64')), dec.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export async function gravarToken(token, expiraEm, cfg = config()) {
  const payload = {
    cifrado: cifrar(token, cfg),
    expiraEm: expiraEm || null,
    gravadoEm: new Date().toISOString(),
  };
  await gravar(ARQUIVO, JSON.stringify(payload, null, 1), cfg, 'ig-prescricoes: token do Meta (cifrado)');
  return payload;
}

export async function lerToken(cfg = config()) {
  if (cfg.metaToken) return cfg.metaToken;
  const bruto = await ler(ARQUIVO, cfg);
  if (!bruto) return '';
  try {
    const j = JSON.parse(bruto);
    if (j.expiraEm && new Date(j.expiraEm).getTime() < Date.now() - 60000) return '';
    return decifrar(j.cifrado, cfg);
  } catch {
    return '';
  }
}
