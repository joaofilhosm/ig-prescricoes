import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extrairPost, normalizarPost } from '../src/normalizar.js';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FX = JSON.parse(fs.readFileSync(path.join(RAIZ, 'testes', 'fixtures', 'patoresumida-minimax.json'), 'utf8'));

test('aceita o estilo de OCR com rotulo em linha propria (MiniMax)', () => {
  const ext = extrairPost(FX.slides[0]);
  assert.equal(ext.titulo, 'DEPRESSÃO NO ADOLESCENTE');
  assert.equal(ext.especialidade, 'Psiquiatria');
  assert.match(ext.antecedentes, /PHQ-A 17/);
  assert.match(ext.idadePeso, /52 kg/);
  assert.match(ext.casoClinico, /Nega uso de substâncias/);
  assert.match(ext.atencao, /Aviso da FDA/);
  assert.match(ext.base, /NICE NG134, 2019/);
  assert.equal(ext.itens.length, 3);
  assert.equal(ext.itens[0].nome, 'Fluoxetina 20 mg/mL (gotas)');
  assert.equal(ext.itens[0].qtd, '1 frasco');
  assert.equal(ext.itens[2].qtd, 'na consulta');
});

test('normaliza igual no estilo MiniMax', () => {
  const q = normalizarPost(extrairPost(FX.slides[0]), {
    permalink: FX.permalink, autor: FX.autor, data: FX.data,
  });
  assert.equal(q.q, 'Depressão no adolescente');
  assert.equal(q.ped, true);
  assert.equal(q.area, 'Pediatria');
  assert.match(q.ps[0].rx, /1\. Fluoxetina 20 mg\/mL \(gotas\) ------------ 1 frasco/);
  assert.match(q.ps[0].rx, /Sig\.: 1 gota = 2 mg\./);
  assert.match(q.ps[0].rx, /3\. Plano de segurança ------------ na consulta/);
});
