// Fila manual: registra posts (com as URLs das imagens) para o agente processar.
// Serve para backfill pontual sem depender da leitura automatica do Instagram.

import { config as appConfig } from '../src/config.js';
import { ler, gravar } from '../src/store/index.js';

export const config = { maxDuration: 30 };

export default async function handler(req, res) {
  const cfg = appConfig();
  const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!cfg.adminToken || auth !== cfg.adminToken) {
    return res.status(401).json({ erro: 'informe Authorization: Bearer <ADMIN_TOKEN>' });
  }
  if (req.method === 'GET') {
    const bruto = await ler('fila.json', cfg);
    return res.json(bruto ? JSON.parse(bruto) : { posts: [] });
  }
  if (req.method !== 'POST') return res.status(405).json({ erro: 'use GET ou POST' });
  const corpo = req.body || {};
  const entrada = {
    permalink: corpo.permalink || '',
    autor: corpo.autor || '',
    data: corpo.data || '',
    legenda: corpo.legenda || '',
    imagens: Array.isArray(corpo.imagens) ? corpo.imagens.filter(Boolean) : [],
  };
  if (!entrada.imagens.length) {
    return res.status(400).json({ erro: 'informe imagens: [url...]' });
  }
  const bruto = await ler('fila.json', cfg);
  const atual = bruto ? JSON.parse(bruto) : { posts: [] };
  atual.posts = atual.posts || [];
  atual.posts.push(entrada);
  await gravar('fila.json', JSON.stringify(atual, null, 1), cfg, 'ig-prescricoes: fila manual');
  return res.json({ ok: true, total: atual.posts.length });
}
