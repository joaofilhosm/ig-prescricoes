// Fonte 1: Graph API do Meta (Instagram Business Discovery).
// Exige conta IG Professional (Business ou Creator) e o alvo tambem professional.

import { config } from '../config.js';

function graphUrl(cfg, path) {
  return 'https://graph.facebook.com/' + cfg.graphVersion + path;
}

export async function descobrirPosts(conta, cfg = config()) {
  if (!cfg.metaToken || !cfg.metaUserId) {
    throw new Error('META_ACCESS_TOKEN e META_USER_ID sao obrigatorios para a fonte graph.');
  }
  const campos = 'id,caption,media_type,media_url,permalink,timestamp,'
    + 'children{id,media_type,media_url}';
  const posts = [];
  let url = graphUrl(cfg, '/' + cfg.metaUserId)
    + '?fields=' + encodeURIComponent('business_discovery.username(' + conta + '){media.limit(50){' + campos + '}}')
    + '&access_token=' + encodeURIComponent(cfg.metaToken);
  let paginas = 0;
  while (url && paginas < 40) {
    const r = await fetch(url);
    const j = await r.json().catch(() => ({}));
    if (j.error) {
      throw new Error('Graph API: ' + (j.error.message || 'erro desconhecido'));
    }
    const bd = j.business_discovery;
    if (!bd) {
      throw new Error('business_discovery sem resultado para ' + conta
        + ' (a conta alvo precisa ser Business ou Creator).');
    }
    const media = bd.media && bd.media.data ? bd.media.data : [];
    for (const m of media) {
      posts.push({
        id: m.id,
        permalink: m.permalink || '',
        legenda: m.caption || '',
        data: m.timestamp || '',
        tipo: m.media_type || '',
        imagens: (m.children && m.children.data ? m.children.data : [])
          .filter((c) => c.media_url)
          .map((c) => c.media_url),
        capa: m.media_url || '',
      });
    }
    const pag = bd.media && bd.media.paging && bd.media.paging.next;
    url = pag || null;
    paginas++;
  }
  return posts;
}
