import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrairPost, normalizarPost, montarRx } from '../src/normalizar.js';
import { FIXTURE } from './detectar.test.js';

test('extrai os campos do slide de prescricao', () => {
  const ext = extrairPost(FIXTURE.slides);
  assert.equal(ext.especialidade, 'Psiquiatria');
  assert.equal(ext.categoria, 'Prescrição');
  assert.equal(ext.selo, 'VO · GOTAS');
  assert.match(ext.antecedentes, /PHQ-A 17/);
  assert.match(ext.idadePeso, /52 kg/);
  assert.match(ext.casoClinico, /Nega uso de substâncias/);
  assert.match(ext.atencao, /Aviso da FDA/);
  assert.match(ext.base, /NICE NG134, 2019/);
  assert.equal(ext.itens.length, 3);
  assert.equal(ext.itens[0].nome, 'Fluoxetina 20 mg/mL (gotas)');
  assert.equal(ext.itens[0].qtd, '1 frasco');
  assert.match(ext.itens[0].posologia.join(' '), /1 gota = 2 mg/);
});

test('monta a receita no formato do PlantaoN (numero, nome, 12 tracos, posologia)', () => {
  const ext = extrairPost(FIXTURE.slides);
  const rx = montarRx(ext.itens);
  const linhas = rx.split('\n');
  assert.equal(linhas[0], '1. Fluoxetina 20 mg/mL (gotas) ------------ 1 frasco');
  assert.match(linhas[1], /^Sig\.: 1 gota = 2 mg\./);
  assert.equal(linhas[2], '2. Psicoterapia (TCC ou interpessoal) ------------ semanal');
  assert.match(rx, /3\. Plano de segurança ------------ na consulta/);
});

test('normaliza para o schema de quadro do PlantaoN', () => {
  const ext = extrairPost(FIXTURE.slides);
  const q = normalizarPost(ext, { permalink: FIXTURE.permalink, autor: FIXTURE.autor, data: FIXTURE.data });
  assert.equal(q.q, 'Depressão no adolescente');
  assert.equal(q.tipo, 'prescricao');
  assert.equal(q.ped, true);
  assert.equal(q.area, 'Pediatria');
  assert.equal(q.especialidade, 'Psiquiatria');
  assert.equal(q.origem, FIXTURE.permalink);
  assert.match(q.fonte, /Instagram @patoresumida/);
  assert.equal(q.ps.length, 1);
  assert.equal(q.or.length, 1);
  assert.equal(q.or[0].n, 'ATENÇÃO');
  assert.match(q.tags, /fluoxetina/i);
});
