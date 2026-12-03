#!/usr/bin/env node
// Smoke local: sobe os handlers da Vercel em HTTP comum e confere as rotas.
// Requer um "GitHub" falso em memoria (o catalogo fica em memoria durante o teste).

import http from 'node:http';
import handlerStatus from '../api/status.js';
import handlerCatalog from '../api/catalog.js';
import handlerIngest from '../api/ingest.js';
import handlerFontes from '../api/fontes.js';
import handlerMcp from '../api/mcp.js';

const memoria = new Map();

function respondeJson(res, status, obj) {
  const txt = JSON.stringify(obj);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' });
  res.end(txt);
}

async function fakeGithub(req, res) {
  if (req.method === 'PUT') {
    let bruto = '';
    for await (const c of req) bruto += c;
    const j = JSON.parse(bruto || '{}');
    const caminho = decodeURIComponent(req.url.replace(/^\/repos\/[^/]+\/[^/]+\/contents\//, '').split('?')[0]);
    memoria.set(caminho, Buffer.from(String(j.content || ''), 'base64').toString('utf8'));
    return respondeJson(res, 200, { content: { path: caminho, sha: 'fake' } });
  }
  if (req.method === 'GET') {
    const caminho = decodeURIComponent(req.url.replace(/^\/repos\/[^/]+\/[^/]+\/contents\//, '').split('?')[0]);
    if (!memoria.has(caminho)) return respondeJson(res, 404, { message: 'not found' });
    return respondeJson(res, 200, { content: Buffer.from(memoria.get(caminho), 'utf8').toString('base64'), sha: 'fake' });
  }
  return respondeJson(res, 404, {});
}

async function main() {
  const github = http.createServer(fakeGithub);
  await new Promise((r) => github.listen(0, '127.0.0.1', r));
  const gbase = 'http://127.0.0.1:' + github.address().port;
  process.env.GITHUB_API_BASE = gbase;
  process.env.GITHUB_TOKEN = 'fake';
  process.env.GITHUB_REPO = 'teste/teste';
  process.env.CRON_SECRET = 'segredo-cron';
  process.env.ADMIN_TOKEN = 'segredo-admin';

  const app = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let body = {};
    if (req.method === 'POST') {
      let bruto = '';
      for await (const c of req) bruto += c;
      try { body = bruto ? JSON.parse(bruto) : {}; } catch { body = {}; }
    }
    req.query = Object.fromEntries(url.searchParams);
    req.body = body;
    // shim dos helpers do runtime da Vercel (res.json / res.status)
    res.json = (obj) => respondeJson(res, 200, obj);
    res.status = (code) => ({
      json: (obj) => respondeJson(res, code, obj),
      end: () => res.end(),
      send: (txt) => { res.writeHead(code); res.end(txt); },
    });
    const rota = url.pathname;
    const handler = rota.startsWith('/mcp') ? handlerMcp
      : rota.startsWith('/api/status') ? handlerStatus
      : rota.startsWith('/api/catalog') ? handlerCatalog
      : rota.startsWith('/api/ingest') ? handlerIngest
      : rota.startsWith('/api/fontes') ? handlerFontes
      : null;
    if (!handler) return respondeJson(res, 404, { erro: 'rota inexistente' });
    return handler(req, res);
  });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.address().port;

  const checagens = [];
  const ok = (nome, cond, extra) => {
    checagens.push({ nome, cond: Boolean(cond), extra });
    if (!cond) console.error('FALHOU: ' + nome + (extra ? ' -> ' + extra : ''));
  };

  const status = await fetch(base + '/api/status').then((r) => r.json());
  ok('GET /api/status responde', status.ok === true, JSON.stringify(status).slice(0, 120));
  ok('status mostra credenciais', status.credenciais && 'leitura' in status.credenciais);

  const catalogo = await fetch(base + '/api/catalog').then((r) => r.json());
  ok('GET /api/catalog responde com arrays', Array.isArray(catalogo.quadros) && Array.isArray(catalogo.indice));

  const negado = await fetch(base + '/api/ingest', { method: 'POST' });
  ok('POST /api/ingest sem token responde 401', negado.status === 401, 'status ' + negado.status);

  const fila = await fetch(base + '/api/fontes', {
    method: 'POST',
    headers: { authorization: 'Bearer segredo-admin', 'content-type': 'application/json' },
    body: JSON.stringify({ permalink: 'https://instagram.com/p/x', imagens: ['https://exemplo/a.jpg'] }),
  });
  ok('POST /api/fontes com token aceita a fila', fila.status === 200, 'status ' + fila.status);

  const lista = await fetch(base + '/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  }).then((r) => r.text());
  ok('POST /mcp lista ferramentas', lista.includes('prescricoes_buscar'), lista.slice(0, 120));

  const chamada = await fetch(base + '/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0', id: 2, method: 'tools/call',
      params: { name: 'ingestao_status', arguments: {} },
    }),
  }).then((r) => r.text());
  ok('POST /mcp chama ferramenta', chamada.includes('ultimoCiclo'), chamada.slice(0, 160));

  app.close();
  github.close();

  const falhas = checagens.filter((c) => !c.cond);
  console.log(checagens.map((c) => (c.cond ? 'ok   ' : 'FALHA') + ' - ' + c.nome).join('\n'));
  console.log('\n' + (checagens.length - falhas.length) + '/' + checagens.length + ' checagens ok');
  process.exit(falhas.length ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
