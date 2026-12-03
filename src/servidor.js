// Servidor MCP: ferramentas de leitura do catalogo de prescricoes transcritas do Instagram.
// Todas as ferramentas sao somente leitura.

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { ler } from './store/index.js';
import { lerEstado } from './estado.js';
import { config } from './config.js';
import { norm } from './util.js';

let cache = { quando: 0, indice: [], quadros: [] };

export async function catalogo(cfg = config(), forcar = false) {
  const agora = Date.now();
  if (!forcar && agora - cache.quando < 20000 && cache.quadros.length) return cache;
  try {
    const bq = await ler('quadros.json', cfg);
    const bi = await ler('indice.json', cfg);
    cache = {
      quando: agora,
      quadros: bq ? JSON.parse(bq) : [],
      indice: bi ? JSON.parse(bi) : [],
    };
  } catch {
    if (!cache.quadros.length) cache = { quando: agora, quadros: [], indice: [] };
  }
  return cache;
}

// Todos os termos precisam casar (mesma regra da busca do PlantaoN).
export function buscarItens(indice, query, opcoes = {}) {
  const area = opcoes.area || null;
  const ped = opcoes.ped === undefined ? null : opcoes.ped;
  const termos = String(query || '').split(/[\s,;]+/).map((t) => norm(t)).filter(Boolean);
  const out = [];
  for (const it of indice) {
    if (area && it.area !== area) continue;
    if (ped !== null && Boolean(it.ped) !== ped) continue;
    if (!termos.length) { out.push({ it, score: 0 }); continue; }
    const nome = norm(it.q);
    const tags = norm(it.tags || '');
    const corpo = norm(it.q + ' ' + it.area + ' ' + (it.tags || '') + ' ' + (it.doc || ''));
    let score = 0;
    let ok = true;
    for (const t of termos) {
      const noNome = nome.includes(t);
      const nasTags = tags.includes(t);
      if (!(noNome || nasTags || corpo.includes(t))) { ok = false; break; }
      score += noNome ? 10 : nasTags ? 5 : 1;
      if (nome.startsWith(t)) score += 6;
    }
    if (ok) out.push({ it, score });
  }
  if (termos.length) out.sort((a, b) => b.score - a.score || a.it.q.localeCompare(b.it.q));
  return out.map((r) => r.it);
}

export const FERRAMENTAS = [
  {
    name: 'prescricoes_listar',
    description: 'Lista as prescricoes transcritas de carrossel do Instagram, com area clinica, faixa (pediatrica ou adulta) e contagem de itens.',
    inputSchema: {
      type: 'object',
      properties: {
        area: { type: 'string', description: 'Area clinica (ex.: Pediatria, Psiquiatria, Uro, gineco e IST)' },
        ped: { type: 'boolean', description: 'Filtra por pediatrica (true) ou adulta (false)' },
        limite: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
      },
      additionalProperties: false,
    },
    annotations: { title: 'Listar prescricoes', readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: 'prescricoes_buscar',
    description: 'Busca prescricoes por termo clinico (todos os termos precisam casar). Use para achar quadro por medicamento, sindrome ou tema.',
    inputSchema: {
      type: 'object',
      properties: {
        termos: { type: 'string', description: 'Termos de busca, separados por espaco' },
        area: { type: 'string' },
        limite: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
      },
      required: ['termos'],
      additionalProperties: false,
    },
    annotations: { title: 'Buscar prescricao', readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: 'prescricoes_detalhe',
    description: 'Devolve a prescricao completa (antecedente, caso clinico, itens com posologia, atencao e referencia da fonte).',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Identificador do quadro' } },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: { title: 'Detalhe da prescricao', readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: 'prescricoes_fontes',
    description: 'Lista a proveniencia das prescricoes: autor do post, link do carrossel e referencia bibliografica citada no slide.',
    inputSchema: {
      type: 'object',
      properties: { limite: { type: 'integer', minimum: 1, maximum: 200, default: 50 } },
      additionalProperties: false,
    },
    annotations: { title: 'Listar fontes', readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: 'ingestao_status',
    description: 'Estado da coleta automatica: ultimo ciclo, quantos posts foram vistos, ignorados e erros.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'Status da ingestao', readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
];

export async function executar(nome, args, cfg = config()) {
  const a = args || {};
  const cat = await catalogo(cfg, true);
  switch (nome) {
    case 'prescricoes_listar': {
      const itens = buscarItens(cat.indice, '', {
        area: a.area || null,
        ped: a.ped === undefined ? null : Boolean(a.ped),
      }).slice(0, a.limite || 50);
      return { total: cat.quadros.length, itens };
    }
    case 'prescricoes_buscar': {
      const itens = buscarItens(cat.indice, a.termos || '', {
        area: a.area || null,
      }).slice(0, a.limite || 20);
      return { total: itens.length, itens };
    }
    case 'prescricoes_detalhe': {
      const q = cat.quadros.find((x) => x.id === a.id);
      if (!q) return { erro: 'item nao encontrado: ' + a.id };
      return q;
    }
    case 'prescricoes_fontes': {
      const itens = cat.quadros.slice(0, a.limite || 50).map((q) => ({
        id: q.id, q: q.q, area: q.area, ped: Boolean(q.ped),
        autor: q.autor || '', origem: q.origem || '', base: q.base || '',
        especialidade: q.especialidade || '', data: q.data || '',
      }));
      return { total: itens.length, itens };
    }
    case 'ingestao_status': {
      const estado = await lerEstado(cfg).catch(() => null);
      return {
        ultimoCiclo: estado?.ultimoCiclo || null,
        processados: Object.keys(estado?.processados || {}).length,
        ignorados: Object.keys(estado?.ignorados || {}).length,
        erros: Object.keys(estado?.erros || {}).length,
      };
    }
    default:
      return { erro: 'ferramenta desconhecida: ' + nome };
  }
}

export function buildServer() {
  const server = new Server(
    { name: 'ig-prescricoes', version: '1.0.0' },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: FERRAMENTAS }));
  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const nome = req.params.name;
    const saida = await executar(nome, req.params.arguments || {});
    return {
      content: [{ type: 'text', text: JSON.stringify(saida, null, 2) }],
    };
  });
  return server;
}
