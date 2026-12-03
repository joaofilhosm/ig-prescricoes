// Selecao da fonte de leitura do Instagram.

import { config } from '../config.js';
import * as graph from './graph.js';
import * as apify from './apify.js';
import * as arquivo from './arquivo.js';

const IMPLEMENTACOES = { graph, apify, arquivo };

export async function descobrirPosts(conta, cfg = config()) {
  const impl = IMPLEMENTACOES[cfg.fonte];
  if (!impl) {
    throw new Error('Nenhuma fonte configurada. Defina META_ACCESS_TOKEN, APIFY_TOKEN ou FONTES_ARQUIVO.');
  }
  return impl.descobrirPosts(conta, cfg);
}
