import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transcreverImagem } from '../src/visao.js';

test('cai para o MiniMax quando o Gemini falha', async () => {
  const original = globalThis.fetch;
  const chamadas = [];
  globalThis.fetch = async (url) => {
    chamadas.push(String(url));
    if (String(url).includes('generativelanguage')) {
      return { ok: false, status: 404, text: async () => 'modelo indisponivel' };
    }
    if (String(url).includes('minimax')) {
      const corpo = JSON.stringify({ linhas: ['Rp/', '1. Teste 1 mg'] });
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: corpo } }] }),
      };
    }
    throw new Error('url inesperada: ' + url);
  };
  try {
    const cfg = {
      geminiKey: 'x',
      geminiModel: 'gemini-teste',
      geminiFallbacks: [],
      geminiKeys: ['x'],
      minimaxKey: 'y',
      minimaxModel: 'MiniMax-teste',
      minimaxBase: 'https://api.minimax.io',
      minimaxTimeoutMs: 1000,
    };
    const r = await transcreverImagem(Buffer.from('imagem'), 'image/png', cfg);
    assert.equal(r.provedor, 'minimax:MiniMax-teste');
    assert.deepEqual(r.linhas, ['Rp/', '1. Teste 1 mg']);
    assert.ok(chamadas.some((u) => u.includes('minimax')));
  } finally {
    globalThis.fetch = original;
  }
});

test('sem nenhum provedor devolve erro claro', async () => {
  const cfg = { geminiKey: '', minimaxKey: '', ollamaKey: '', ollamaVisao: false };
  await assert.rejects(() => transcreverImagem(Buffer.from('i'), 'image/png', cfg), /provedor de visao/);
});
