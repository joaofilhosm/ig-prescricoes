// Fonte 2: Apify (Instagram Scraper). Sem login, mas e servico pago.

import { config } from '../config.js';

export async function descobrirPosts(conta, cfg = config()) {
  if (!cfg.apifyToken) throw new Error('APIFY_TOKEN e obrigatorio para a fonte apify.');
  const ator = cfg.apifyActor;
  const url = 'https://api.apify.com/v2/acts/' + encodeURIComponent(ator) + '/runs?token='
    + encodeURIComponent(cfg.apifyToken) + '&waitForFinish=300';
  const entrada = { usernames: [conta], resultsLimit: 100, addParentInfo: false };
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ input: entrada }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.data) {
    throw new Error('Apify ' + r.status + ': ' + String(j.message || '').slice(0, 300));
  }
  const datasetId = j.data.defaultDatasetId;
  const itens = await fetch('https://api.apify.com/v2/datasets/' + datasetId + '/items?token='
    + encodeURIComponent(cfg.apifyToken) + '&clean=true&format=json')
    .then((x) => x.json());
  const lista = Array.isArray(itens) ? itens : (itens.items || []);
  return lista.map((it) => ({
    id: it.shortCode || it.id || it.url || '',
    permalink: it.url || it.postUrl || '',
    legenda: it.caption || it.title || '',
    data: it.timestamp || it.date || '',
    tipo: it.type || 'CAROUSEL_ALBUM',
    imagens: []
      .concat(it.childImages || [], it.images || [], it.imageUrl ? [it.imageUrl] : [])
      .filter(Boolean),
    capa: it.imageUrl || '',
  })).filter((p) => p.imagens.length || p.permalink);
}
