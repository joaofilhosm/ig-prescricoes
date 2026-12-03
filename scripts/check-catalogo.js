#!/usr/bin/env node
// Verificacao de build: o catalogo publicado tem de passar no QC sem nenhum achado.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validar } from '../src/validar.js';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DADOS = path.join(RAIZ, 'dados');

function carregar(nome, padrao) {
  const arquivo = path.join(DADOS, nome);
  if (!fs.existsSync(arquivo)) return padrao;
  try {
    return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  } catch (e) {
    console.error('erro ao ler ' + nome + ': ' + e.message);
    process.exit(1);
  }
}

const quadros = carregar('quadros.json', []);
const indice = carregar('indice.json', []);
const r = validar(indice, quadros);

console.log('itens: ' + quadros.length + ' | indice: ' + indice.length);
if (!r.ok) {
  console.error('\nachados do QC:');
  for (const p of r.problemas) {
    console.error('  [' + p.total + '] ' + p.categoria + ': ' + JSON.stringify(p.detalhe));
  }
  process.exit(1);
}
console.log('QC sem achados');
