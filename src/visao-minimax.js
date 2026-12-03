// Provedor de visao alternativo: MiniMax (API compativel com OpenAI).
// Serve como reserva quando o Gemini esta com a cota esgotada (503/429).

import { PROMPT_OCR } from './prompt-ocr.js';

export async function comMiniMax(buffer, mime, cfg, prazo) {
  const base = String(cfg.minimaxBase || 'https://api.minimax.io').replace(/\/$/, '');
  const r = await fetch(base + '/v1/chat/completions', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + cfg.minimaxKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: cfg.minimaxModel || 'MiniMax-M3.1-Flash',
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: PROMPT_OCR },
          { type: 'image_url', image_url: { url: 'data:' + mime + ';base64,' + buffer.toString('base64') } },
        ],
      }],
    }),
    signal: prazo
      ? AbortSignal.timeout(Math.max(1000, Math.min(Number(cfg.minimaxTimeoutMs || 120000), prazo - Date.now())))
      : AbortSignal.timeout(Number(cfg.minimaxTimeoutMs || 120000)),
  });
  if (!r.ok) {
    const erro = await r.text().catch(() => '');
    throw new Error('MiniMax ' + r.status + ': ' + erro.slice(0, 250));
  }
  const j = await r.json();
  const texto = j?.choices?.[0]?.message?.content || '';
  if (!texto) throw new Error('MiniMax devolveu resposta vazia');
  return texto;
}
