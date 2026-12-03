import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transcreverImagem } from '../src/visao.js';

test('a chamada de visao respeita o prazo do post', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (_url, opts) => {
    const signal = opts && opts.signal;
    if (!signal) return { ok: false, status: 500, text: async () => 'erro' };
    signal.throwIfAborted();
    await new Promise((_, reject) => {
      const t = setTimeout(() => reject(new Error('abortado')), 2000);
      signal.addEventListener('abort', () => { clearTimeout(t); reject(new Error('abortado')); }, { once: true });
    });
    return { ok: false, status: 500, text: async () => 'erro' };
  };
  try {
    const cfg = {
      geminiKey: 'x', geminiModel: 'g', geminiFallbacks: [], geminiKeys: ['x'],
      minimaxKey: '', ollamaKey: '', ollamaVisao: false,
    };
    const inicio = Date.now();
    await assert.rejects(
      () => transcreverImagem(Buffer.from('i'), 'image/png', cfg, Date.now() + 700),
      /abortado/i,
    );
    assert.ok(Date.now() - inicio < 3000, 'nao espera o tempo inteiro da chamada');
  } finally {
    globalThis.fetch = original;
  }
});
