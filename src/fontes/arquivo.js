// Fonte 3: fila manual (JSON). Cada entrada traz as imagens do carrossel.
// Funciona sem qualquer credencial do Instagram: util para backfill pontual.

import fs from 'node:fs/promises';

export async function descobrirPosts(_conta, cfg) {
  if (!cfg.arquivo) throw new Error('FONTES_ARQUIVO e obrigatorio para a fonte arquivo.');
  let bruto;
  if (/^https?:\/\//.test(cfg.arquivo)) {
    bruto = await fetch(cfg.arquivo).then((r) => r.text());
  } else {
    bruto = await fs.readFile(cfg.arquivo, 'utf8');
  }
  const j = JSON.parse(bruto);
  const lista = Array.isArray(j) ? j : (j.posts || []);
  return lista.map((it) => ({
    id: it.id || it.permalink || '',
    permalink: it.permalink || it.url || '',
    legenda: it.legenda || it.caption || '',
    data: it.data || '',
    tipo: it.tipo || 'CAROUSEL_ALBUM',
    imagens: (it.imagens || []).filter(Boolean),
    capa: it.capa || '',
  }));
}
