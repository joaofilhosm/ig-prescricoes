// Armazenamento alternativo: Vercel Blob.

import { config } from '../config.js';

const BASE = 'https://blob.vercel-storage.com/v1';

export async function ler(nome, cfg = config()) {
  const listagem = await fetch(BASE + '?token=' + encodeURIComponent(cfg.blobToken) + '&limit=1000')
    .then((r) => (r.ok ? r.json() : { blobs: [] }))
    .catch(() => ({ blobs: [] }));
  const alvo = 'dados/' + nome;
  const achado = (listagem.blobs || []).find((b) => b.pathname === alvo);
  if (!achado) return null;
  const r = await fetch(achado.downloadUrl || achado.url);
  if (!r.ok) return null;
  return r.text();
}

export async function gravar(nome, conteudo, cfg = config(), _mensagem) {
  const pathname = 'dados/' + nome;
  const r = await fetch(BASE + '/upload?pathname=' + encodeURIComponent(pathname)
    + '&token=' + encodeURIComponent(cfg.blobToken), {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + cfg.blobToken,
      'content-type': 'application/json; charset=utf-8',
      'x-content-type': 'application/json; charset=utf-8',
    },
    body: conteudo,
  });
  if (!r.ok) throw new Error('Blob ' + r.status + ': ' + (await r.text().catch(() => '')).slice(0, 200));
  return r.json();
}
