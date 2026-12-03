// Escolhe o armazenamento e expoe a mesma interface (ler/gravar).

import { config } from '../config.js';
import * as github from './github.js';
import * as blob from './blob.js';

export function loja(cfg = config()) {
  // Leitura do catalogo publico funciona sem token; gravar exige GITHUB_TOKEN
  // (repo privado) ou BLOB_READ_WRITE_TOKEN.
  if (cfg.githubToken || cfg.githubRepo) return { nome: 'github', ...github };
  if (cfg.blobToken) return { nome: 'blob', ...blob };
  throw new Error('Sem armazenamento: defina GITHUB_REPO, GITHUB_TOKEN ou BLOB_READ_WRITE_TOKEN.');
}

export async function ler(nome, cfg = config()) {
  return loja(cfg).ler(nome, cfg);
}

export async function gravar(nome, conteudo, cfg = config(), mensagem) {
  return loja(cfg).gravar(nome, conteudo, cfg, mensagem);
}
