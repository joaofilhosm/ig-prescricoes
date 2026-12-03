import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buscarItens, FERRAMENTAS } from '../src/servidor.js';

const indice = [
  { id: 'depressao-no-adolescente', q: 'Depressão no adolescente', area: 'Pediatria', ped: true, tags: 'psiquiatria depressao adolescente fluoxetina', doc: 'Prescrição (Instagram)', fonte: 'Instagram @patoresumida' },
  { id: 'asma-bronquiolite', q: 'Asma e bronquiolite', area: 'Pediatria', ped: true, tags: 'asma bronquiolite', doc: 'Prescrição (Instagram)', fonte: 'Instagram @patoresumida' },
];

test('busca exige todos os termos', () => {
  assert.equal(buscarItens(indice, 'depressao adolescente').length, 1);
  assert.equal(buscarItens(indice, 'depressao asma').length, 0);
  assert.equal(buscarItens(indice, 'fluoxetina').length, 1);
});

test('filtra por area e faixa', () => {
  assert.equal(buscarItens(indice, '', { ped: true }).length, 2);
  assert.equal(buscarItens(indice, '', { ped: false }).length, 0);
  assert.equal(buscarItens(indice, '', { area: 'Psiquiatria' }).length, 0);
});

test('catalogo de ferramentas MCP e somente leitura', () => {
  assert.ok(FERRAMENTAS.length >= 5);
  for (const f of FERRAMENTAS) assert.equal(f.annotations.readOnlyHint, true);
});
