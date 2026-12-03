// Armazenamento primario: o proprio repositorio GitHub (versionado, auditavel, rollback).
// O catalogo vive em dados/quadros.json, dados/indice.json e dados/estado.json.

import { config } from '../config.js';

function apiBase(cfg) {
  return cfg.githubApiBase || 'https://api.github.com';
}

function caminho(caminho) {
  return 'dados/' + caminho;
}

function headers(cfg) {
  return {
    authorization: 'Bearer ' + cfg.githubToken,
    accept: 'application/vnd.github+json',
    'user-agent': 'ig-prescricoes',
  };
}

export async function ler(nome, cfg = config()) {
  // Repositorio publico: leitura sem token (raw). Com token: API (permite repo privado).
  if (!cfg.githubToken) {
    const raw = cfg.githubRawBase + '/' + cfg.githubRepo + '/' + cfg.githubBranch + '/' + caminho(nome);
    const rr = await fetch(raw, { headers: { 'user-agent': 'ig-prescricoes' } });
    if (rr.status === 404) return null;
    if (!rr.ok) throw new Error('GitHub raw ' + rr.status + ': ' + raw.slice(0, 160));
    return rr.text();
  }
  const url = apiBase(cfg) + '/repos/' + cfg.githubRepo + '/contents/' + caminho(nome)
    + '?ref=' + encodeURIComponent(cfg.githubBranch);
  const r = await fetch(url, { headers: headers(cfg) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('GitHub ' + r.status + ': ' + (await r.text().catch(() => '')).slice(0, 200));
  const j = await r.json();
  const conteudo = Buffer.from(String(j.content || '').replace(/\n/g, ''), 'base64').toString('utf8');
  return conteudo;
}

export async function gravar(nome, conteudo, cfg = config(), mensagem) {
  const base = apiBase(cfg) + '/repos/' + cfg.githubRepo + '/contents/' + caminho(nome);
  const h = { ...headers(cfg), 'content-type': 'application/json' };
  const atual = await fetch(base + '?ref=' + encodeURIComponent(cfg.githubBranch), { headers: h })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  const corpo = {
    message: mensagem || ('ig-prescricoes: atualiza ' + nome),
    content: Buffer.from(conteudo, 'utf8').toString('base64'),
    branch: cfg.githubBranch,
  };
  if (atual && atual.sha) corpo.sha = atual.sha;
  const r = await fetch(base, { method: 'PUT', headers: h, body: JSON.stringify(corpo) });
  if (!r.ok) throw new Error('GitHub PUT ' + r.status + ': ' + (await r.text().catch(() => '')).slice(0, 300));
  return r.json();
}
