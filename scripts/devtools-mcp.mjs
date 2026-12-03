#!/usr/bin/env node
// Cliente do MCP oficial da Meta (https://mcp.facebook.com/devtools).
// Usa o token do Meta guardado pelo fluxo de autorizacao do proprio projeto.
//
//   node scripts/devtools-mcp.mjs listar
//   node scripts/devtools-mcp.mcp <nome_da_ferramenta> '{"arg":1}'
//
// O token vem de META_ACCESS_TOKEN ou do arquivo cifrado dados/meta-token.json.

import { lerToken } from '../src/meta-token.js';
import { config } from '../src/config.js';

const ENDPOINT = 'https://mcp.facebook.com/devtools';

export async function chamar(nome, argumentos = {}) {
  const cfg = config();
  const token = await lerToken(cfg);
  if (!token) {
    throw new Error('Sem token do Meta. Autorize em https://ig-prescricoes.vercel.app/api/auth/meta/start');
  }
  const r = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + token,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: nome, arguments: argumentos },
    }),
  });
  const bruto = await r.text();
  const limpo = bruto.split('\n').filter((l) => !l.startsWith('event:')).join('\n').replace(/data: /g, '');
  try {
    const j = JSON.parse(limpo);
    return j.result?.content?.[0]?.text ?? j;
  } catch {
    return limpo;
  }
}

export async function listar() {
  const cfg = config();
  const token = await lerToken(cfg);
  if (!token) throw new Error('Sem token do Meta.');
  const r = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + token,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  });
  const bruto = await r.text();
  const limpo = bruto.split('\n').filter((l) => !l.startsWith('event:')).join('\n').replace(/data: /g, '');
  return JSON.parse(limpo);
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const cmd = process.argv[2] || 'listar';
  const out = cmd === 'listar'
    ? await listar()
    : await chamar(cmd, process.argv[3] ? JSON.parse(process.argv[3]) : {});
  console.log(typeof out === 'string' ? out : JSON.stringify(out, null, 2));
}
