import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrairPost, normalizarPost } from '../src/normalizar.js';
import { indiceDe } from '../src/pipeline.js';
import { validar } from '../src/validar.js';
import { FIXTURE } from './detectar.test.js';

function catalogoDeExemplo() {
  const ext = extrairPost(FIXTURE.slides);
  const q = normalizarPost(ext, { permalink: FIXTURE.permalink, autor: FIXTURE.autor, data: FIXTURE.data });
  const quadros = [q];
  return { quadros, indice: quadros.map(indiceDe) };
}

test('QC passa sem achados no quadro transcrito', () => {
  const { quadros, indice } = catalogoDeExemplo();
  const r = validar(indice, quadros);
  assert.deepEqual(r.problemas, []);
  assert.equal(r.ok, true);
});

test('QC pega item sem receita e com area fora da taxonomia', () => {
  const { quadros, indice } = catalogoDeExemplo();
  const quebrado = JSON.parse(JSON.stringify(quadros[0]));
  quebrado.ps = [];
  quebrado.area = 'Alimentacao';
  const r = validar(indice.map((i) => (i.id === quebrado.id ? { ...i, area: 'Alimentacao' } : i)), [quebrado]);
  assert.equal(r.ok, false);
  assert.ok(r.problemas.some((p) => p.categoria === 'area fora da taxonomia'));
  assert.ok(r.problemas.some((p) => p.categoria === 'item sem bloco de prescricao'));
});

test('QC pega separador fora do padrao de 12 tracos', () => {
  const { quadros, indice } = catalogoDeExemplo();
  const quebrado = JSON.parse(JSON.stringify(quadros[0]));
  quebrado.ps[0].rx = quebrado.ps[0].rx.replace(/------------/, '---');
  const r = validar(indice, [quebrado]);
  assert.equal(r.ok, false);
  assert.ok(r.problemas.some((p) => p.categoria.includes('separadores')));
});
