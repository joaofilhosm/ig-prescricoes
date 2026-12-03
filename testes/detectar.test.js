import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectarPadrao, acharTitulo } from '../src/detectar.js';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const FIXTURE = JSON.parse(fs.readFileSync(path.join(RAIZ, 'testes', 'fixtures', 'patoresumida-depressao.json'), 'utf8'));

test('reconhece o padrao de prescricao no carrossel de referencia', () => {
  const d = detectarPadrao(FIXTURE.slides);
  assert.equal(d.casa, true);
  assert.ok(d.sinais.includes('marcador Rp/'));
  assert.ok(d.sinais.includes('assinatura e carimbo'));
  assert.ok(d.sinais.includes('antecedente'));
});

test('ignora carrossel que nao tem o molde de prescricao', () => {
  const d = detectarPadrao([{ n: 1, linhas: ['Dica de bolso', 'Hidrate-se bem todos os dias'] }]);
  assert.equal(d.casa, false);
});

test('acha o titulo do quadro e nao confunde com a barra de categoria', () => {
  assert.equal(acharTitulo(FIXTURE.slides), 'DEPRESSÃO NO ADOLESCENTE');
});
