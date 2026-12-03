// Visao: a visao so faz OCR. Toda a estrutura do quadro vem do parse deterministico
// (src/normalizar.js). Isso mantem a transcricao auditavel e evita invencao.

import { config } from './config.js';

export const PROMPT_OCR = [
  'Voce transcreve imagens de slides de prescricao medica.',
  'Transcreva TODO o texto visivel, na ordem de leitura (de cima para baixo, da esquerda para a direita).',
  'Preserve exatamente: maiusculas, acentuacao, numeros, unidades, dosagens, abreviaturas, parenteses e pontuacao.',
  'Nao resuma, nao interprete, nao corrija, nao traduza, nao complete o que nao esta legivel.',
  'Cada elemento da lista e uma linha do slide. Se nao houver texto, devolva a lista vazia.',
  'Responda somente JSON no formato {"linhas": [...]}.',
].join(' ');

const SCHEMA = {
  type: 'object',
  properties: { linhas: { type: 'array', items: { type: 'string' } } },
  required: ['linhas'],
};

function extrairLinhas(texto) {
  let obj = null;
  try {
    obj = JSON.parse(texto);
  } catch {
    const m = String(texto || '').match(/\{[\s\S]*\}/);
    if (m) {
      try { obj = JSON.parse(m[0]); } catch { obj = null; }
    }
  }
  if (obj && Array.isArray(obj.linhas)) return obj.linhas.map((l) => String(l)).filter(Boolean);
  if (Array.isArray(obj)) return obj.map((l) => String(l)).filter(Boolean);
  return String(texto || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

async function comGemini(buffer, mime, cfg) {
  const base = String(cfg.geminiBase || 'https://generativelanguage.googleapis.com').replace(/\/$/, '');
  const url = base + '/v1beta/models/'
    + encodeURIComponent(cfg.geminiModel) + ':generateContent';
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.geminiKey },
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
  return extrairLinhas(texto);
}

async function comOllama(buffer, cfg) {
  const base = String(cfg.ollamaBase || '').replace(/\/$/, '');
  const r = await fetch(base + '/api/chat', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer ' + cfg.ollamaKey,
    },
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
  return extrairLinhas(j?.message?.content || '');
}

// Transcreve uma imagem. Devolve {linhas, provedor}.
export async function transcreverImagem(buffer, mime = 'image/jpeg', cfg = config()) {
  if (cfg.geminiKey) {
    try {
      return { linhas: await comGemini(buffer, mime, cfg), provedor: 'gemini:' + cfg.geminiModel };
    } catch (e) {
      if (!cfg.ollamaKey) throw e;
    }
  }
  if (cfg.ollamaKey) {
    return { linhas: await comOllama(buffer, cfg), provedor: 'ollama:' + cfg.ollamaModel };
  }
  throw new Error('Nenhum provedor de visao configurado (GEMINI_API_KEY ou OLLAMA_API_KEY).');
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
