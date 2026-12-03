// Visao: a visao so faz OCR. Toda a estrutura do quadro vem do parse deterministico
// (src/normalizar.js). Isso mantem a transcricao auditavel e evita invencao.

import { config } from './config.js';
import { comMiniMax } from './visao-minimax.js';

export const PROMPT_OCR = [
  'Voce transcreve imagens de slides de prescricao medica.',
  'Transcreva TODO o texto visivel, na ordem de leitura (de cima para baixo, da esquerda para a direita).',
  'Preserve exatamente: maiusculas, acentuacao, numeros, unidades, dosagens, abreviaturas, parenteses e pontuacao.',
  'Nao resuma, nao interprete, nao corrija, nao traduza, nao complete o que nao esta legivel.',
  'Cada elemento de "linhas" e uma linha do slide, na ordem.',
  'Mantenha os pontos pontilhados que separam o nome do remedio da quantidade.',
  'Nao extraia nem resuma em campos separados: devolva apenas as linhas, na ordem.',
  'Responda somente JSON no formato {"linhas": [...]}.',
].join(' ');

const SCHEMA = {
  type: 'object',
  properties: { linhas: { type: 'array', items: { type: 'string' } } },
  required: ['linhas'],
};

function extrairObjeto(texto) {
  let obj = null;
  try {
    obj = JSON.parse(texto);
  } catch {
    const m = String(texto || '').match(/\{[\s\S]*\}/);
    if (m) {
      try { obj = JSON.parse(m[0]); } catch { obj = null; }
    }
  }
  const linhas = obj && Array.isArray(obj.linhas)
    ? obj.linhas.map((l) => String(l)).filter(Boolean)
    : (Array.isArray(obj)
      ? obj.map((l) => String(l)).filter(Boolean)
      : String(texto || '').split('\n').map((l) => l.trim()).filter(Boolean));
  const itens = obj && Array.isArray(obj.itens)
    ? obj.itens.filter((i) => i && String(i.nome || '').trim()).map((i, k) => ({
      ordem: k + 1,
      nome: String(i.nome || '').trim(),
      qtd: String(i.quantidade || '').trim(),
      posologia: String(i.posologia || '').trim() ? [String(i.posologia).trim()] : [],
    }))
    : [];
  return { linhas, itens };
}

async function comGeminiModelo(modelo, buffer, mime, cfg, indiceChave = 0, prazoMs = 0) {
  const base = String(cfg.geminiBase || 'https://generativelanguage.googleapis.com').replace(/\/$/, '');
  const url = base + '/v1beta/models/'
    + encodeURIComponent(modelo) + ':generateContent';
  const chaves = cfg.geminiKeys && cfg.geminiKeys.length ? cfg.geminiKeys : [cfg.geminiKey];
  const chave = chaves[indiceChave % chaves.length];
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': chave },
    signal: prazoMs ? AbortSignal.timeout(prazoMs) : undefined,
    body: JSON.stringify({
      contents: [{
        role: 'user',
        parts: [
          { text: PROMPT_OCR },
          { inlineData: { mimeType: mime, data: buffer.toString('base64') } },
        ],
      }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
        responseSchema: SCHEMA,
      },
    }),
  });
  if (!r.ok) {
    const erro = await r.text().catch(() => '');
    throw new Error('Gemini ' + r.status + ': ' + erro.slice(0, 300));
  }
  const j = await r.json();
  const partes = j?.candidates?.[0]?.content?.parts || [];
  const texto = partes.map((p) => p.text || '').join('\n');
  if (!texto) throw new Error('Gemini devolveu resposta vazia (' + (j?.candidates?.[0]?.finishReason || 'sem motivo') + ')');
  return extrairObjeto(texto);
}

// Alta demanda e mudanca de modelo sao comuns: tenta o modelo principal e depois
// os modelos de reserva, com novas tentativas em erro temporario (429/5xx).
const MODELOS_FALLBACK = ['gemini-3.5-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'];
const TEMPORARIO = /Gemini (429|500|502|503|504)/;

// Quando a cota do Gemini acaba (429/503 repetidos), o agente para de insistir
// e cai direto no provedor de reserva ate a cota se repor.
let cotaExpiradaAte = 0;
const PAUSA_COTA_MS = 10 * 60 * 1000;

export function marcarCotaExpirada(ate) {
  cotaExpiradaAte = Math.max(cotaExpiradaAte, Number(ate) || 0);
}

export function lerCotaExpirada() {
  return cotaExpiradaAte;
}

// Com varias chaves do Gemini a cotaima da conta e multiplicada: cada tentativa
// usa a chave seguinte (rodizio), e um 503 de uma chave nao mata o slide.
function restanteMs(prazo) {
  if (!prazo) return 0;
  const ms = prazo - Date.now();
  return ms > 500 ? ms : 500;
}

async function comGemini(buffer, mime, cfg, prazo) {
  if (Date.now() < cotaExpiradaAte) {
    throw new Error('Gemini indisponivel (cota) ate ' + new Date(cotaExpiradaAte).toISOString());
  }
  const lista = [...new Set([cfg.geminiModel, ...(cfg.geminiFallbacks || MODELOS_FALLBACK)].filter(Boolean))];
  const chaves = cfg.geminiKeys && cfg.geminiKeys.length ? cfg.geminiKeys : [cfg.geminiKey];
  let ultimo;
  let tentativa = 0;
  for (const modelo of lista) {
    for (let t = 1; t <= 2; t++) {
      try {
        return await comGeminiModelo(modelo, buffer, mime, cfg, tentativa, restanteMs(prazo));
      } catch (e) {
        ultimo = e;
        tentativa++;
        const msg = String(e.message || '');
        if (!TEMPORARIO.test(msg)) break;
        // 429 (cota) espera mais que 503 (instabilidade)
        const espera = msg.includes('429') ? 4000 : 1200;
        // cota esgotada em todos os modelos: marca a pausa e vai pro reserva
        if (msg.includes('429') || msg.includes('503')) {
          marcarCotaExpirada(Date.now() + PAUSA_COTA_MS);
        }
        await new Promise((r) => setTimeout(r, espera * t));
      }
    }
  }
  throw ultimo || new Error('Gemini indisponivel');
}

async function comOllama(buffer, cfg, prazo) {
  const base = String(cfg.ollamaBase || '').replace(/\/$/, '');
  const r = await fetch(base + '/api/chat', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer ' + cfg.ollamaKey,
    },
    signal: prazo ? AbortSignal.timeout(Math.max(1000, prazo - Date.now())) : undefined,
    body: JSON.stringify({
      model: cfg.ollamaModel,
      stream: false,
      format: 'json',
      options: { temperature: 0.1 },
      messages: [{
        role: 'user',
        content: PROMPT_OCR,
        images: [buffer.toString('base64')],
      }],
    }),
  });
  if (!r.ok) {
    const erro = await r.text().catch(() => '');
    throw new Error('Ollama ' + r.status + ': ' + erro.slice(0, 300));
  }
  const j = await r.json();
  return extrairObjeto(j?.message?.content || '');
}

// Transcreve uma imagem. Devolve {linhas, provedor}.
export async function transcreverImagem(buffer, mime = 'image/jpeg', cfg = config(), prazo = 0) {
  const erros = [];
  const avisos = [];
  if (cfg.geminiKey) {
    try {
      const r = await comGemini(buffer, mime, cfg, prazo);
      return { ...r, provedor: 'gemini:' + cfg.geminiModel, avisos };
    } catch (e) {
      erros.push(e);
      avisos.push('gemini: ' + String(e.message || e).slice(0, 160));
    }
  }
  // reserva 1: MiniMax (mesma chave da sua conta, outra cota)
  if (cfg.minimaxKey) {
    try {
      const texto = await comMiniMax(buffer, mime, cfg, prazo);
      return { ...extrairObjeto(texto), provedor: 'minimax:' + cfg.minimaxModel, avisos };
    } catch (e) {
      erros.push(e);
      avisos.push('minimax: ' + String(e.message || e).slice(0, 160));
    }
  }
  // reserva 2: Ollama (so se o modelo tiver visao)
  if (cfg.ollamaKey && cfg.ollamaVisao) {
    try {
      const r = await comOllama(buffer, cfg, prazo);
      return { ...r, provedor: 'ollama:' + cfg.ollamaModel, avisos };
    } catch (e) {
      erros.push(e);
      avisos.push('ollama: ' + String(e.message || e).slice(0, 160));
    }
  }
  // sem reserva valida, o erro do provedor principal e o que importa
  if (erros.length) throw erros[0];
  throw new Error('Nenhum provedor de visao configurado (GEMINI_API_KEY, MINIMAX_API_KEY ou OLLAMA_API_KEY).');
}

export async function baixarImagem(url, timeoutMs = 30000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'user-agent': 'ig-prescricoes/1.0' } });
    if (!r.ok) throw new Error('imagem ' + r.status + ': ' + url.slice(0, 120));
    const buf = Buffer.from(await r.arrayBuffer());
    const tipo = r.headers.get('content-type') || 'image/jpeg';
    return { buffer: buf, mime: tipo.split(';')[0] };
  } finally {
    clearTimeout(t);
  }
}
