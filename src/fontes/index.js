// Selecao da fonte de leitura do Instagram.

import { config } from '../config.js';
import * as graph from './graph.js';
import * as apify from './apify.js';
import * as arquivo from './arquivo.js';

const IMPLEMENTACOES = { graph, apify, arquivo };

// Coleta os posts de uma conta. A fila manual (POST /api/fontes) entra sempre;
// se a fonte principal falhar (falta de token, por exemplo), o ciclo continua com a fila.
export async function coletarPosts(conta, cfg = config()) {
  const manual = await filaManual(cfg);
  const impl = IMPLEMENTACOES[cfg.fonte];
  if (!impl) {
    return {
      posts: manual,
      erro: 'Nenhuma fonte configurada. Defina META_ACCESS_TOKEN, APIFY_TOKEN ou FONTES_ARQUIVO.',
    };
  }
  try {
    const posts = await impl.descobrirPosts(conta, cfg);
    return { posts: posts.concat(manual), erro: null };
  } catch (e) {
    return { posts: manual, erro: String(e.message || e).slice(0, 300) };
  }
}

async function filaManual(cfg) {
  try {
    const { ler } = await import('../store/index.js');
    const bruto = await ler('fila.json', cfg);
    if (!bruto) return [];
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
  } catch {
    return [];
  }
}
