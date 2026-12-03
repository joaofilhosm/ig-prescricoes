import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularLimite, descreverRitmo } from '../src/ritmo.js';

const cfg = { maxPostosPorCicLo: 8, maxPostosPorCiclo: 8 };

test('sem historico, comeca devagar', () => {
  assert.equal(calcularLimite({ ultimoCiclo: null }, cfg), 2);
});

test('ciclo rapido permite mais posts, ate o teto', () => {
  const estado = { ultimoCiclo: { duracaoSegundos: 60, postsProcessados: 4, erros: 0 } };
  const limite = calcularLimite(estado, cfg);
  assert.ok(limite >= 4, 'ciclos rapidos abrem a porta: ' + limite);
  assert.ok(limite <= 8, 'nunca passa do teto');
});

test('ciclo lento reduz o ritmo', () => {
  const estado = { ultimoCiclo: { duracaoSegundos: 400, postsProcessados: 1, erros: 0 } };
  assert.ok(calcularLimite(estado, cfg) <= 2);
});

test('erros na ultima rodada reduzem o ritmo', () => {
  const base = { duracaoSegundos: 400, postsProcessados: 2 };
  const semErro = calcularLimite({ ultimoCiclo: { ...base, erros: 0 } }, cfg);
  const comErro = calcularLimite({ ultimoCiclo: { ...base, erros: 3 } }, cfg);
  assert.ok(comErro <= semErro, 'erro nunca aumenta o ritmo');
  assert.ok(comErro <= Math.ceil(semErro / 2), 'erro reduz pela metade: ' + semErro + ' -> ' + comErro);
});

test('descreverRitmo mostra o estado', () => {
  const r = descreverRitmo({ ultimoCiclo: { quando: '2026-12-03', duracaoSegundos: 90, postsProcessados: 3, novos: 3, erros: 0 } }, cfg);
  assert.equal(r.teto, 8);
  assert.equal(r.ultimoCiclo.posts, 3);
  assert.ok(r.limite >= 1);
});


import { prazoDoPost } from '../src/pipeline.js';

test('o prazo do post respeita o limite por post e o orcamento da funcao', () => {
  const cfg = { postoSegundosMax: 300 };
  const inicio = Date.now();
  const p1 = prazoDoPost(cfg, inicio, 800);
  const sobra = Math.round((p1 - Date.now()) / 1000);
  assert.ok(sobra <= 300 && sobra > 250, 'no comeco o prazo e o limite por post: ' + sobra);
  const p2 = prazoDoPost(cfg, inicio - 700000, 800);
  const sobra2 = Math.round((p2 - Date.now()) / 1000);
  assert.ok(sobra2 <= 120, 'perto do fim da funcao o prazo encolhe: ' + sobra2);
});
