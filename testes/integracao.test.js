// Teste de ponta a ponta: imagem real -> OCR (Gemini falso) -> parse -> QC -> publicacao.
// Servidores locais fingem o Gemini, o GitHub e a fila de fontes.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIXTURE } from './detectar.test.js';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const IMAGEM_REAL = '/workspace/attachments/282fd9277001f1aa/image.png';
const PNG_MINIMO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
function bytesDaImagem() {
  if (fs.existsSync(IMAGEM_REAL)) return fs.readFileSync(IMAGEM_REAL);
  return PNG_MINIMO;
}

function sobeServidor() {
  const arquivos = new Map();
  let chamadasGemini = 0;
  const servidor = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/fila.json') {
      const corpo = JSON.stringify({
        posts: [{
          permalink: FIXTURE.permalink,
          autor: FIXTURE.autor,
          data: FIXTURE.data,
          imagens: [
            'http://127.0.0.1:' + servidor.address().port + '/slide1.png',
            'http://127.0.0.1:' + servidor.address().port + '/slide2.png',
          ],
        }],
      });
      res.setHeader('content-type', 'application/json');
      return res.end(corpo);
    }
    if (url.pathname.endsWith('.png')) {
      res.setHeader('content-type', 'image/png');
      return res.end(bytesDaImagem());
    }
    if (url.pathname.includes(':generateContent')) {
      let bruto = '';
      req.on('data', (c) => { bruto += c; });
      return req.on('end', () => {
        chamadasGemini++;
        const slide = chamadasGemini === 1 ? FIXTURE.slides[0] : FIXTURE.slides[1];
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ linhas: slide.linhas }) }] } }],
        }));
      });
    }
    if (req.method === 'PUT') {
      let bruto = '';
      req.on('data', (c) => { bruto += c; });
      return req.on('end', () => {
        const j = JSON.parse(bruto || '{}');
        const caminho = decodeURIComponent(url.pathname.replace(/^\/repos\/[^/]+\/[^/]+\/contents\//, ''));
        arquivos.set(caminho, Buffer.from(String(j.content || ''), 'base64').toString('utf8'));
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ content: { path: caminho, sha: 'fake' } }));
      });
    }
    if (req.method === 'GET' && url.pathname.includes('/contents/')) {
      const caminho = decodeURIComponent(url.pathname.replace(/^\/repos\/[^/]+\/[^/]+\/contents\//, '').split('?')[0]);
      if (!arquivos.has(caminho)) { res.statusCode = 404; return res.end('{}'); }
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify({
        content: Buffer.from(arquivos.get(caminho), 'utf8').toString('base64'),
        sha: 'fake',
      }));
    }
    res.statusCode = 404;
    res.end('{}');
  });
  return new Promise((resolve) => {
    servidor.listen(0, '127.0.0.1', () => resolve({ servidor, arquivos, porta: servidor.address().port }));
  });
}

test('pipeline completo: imagem -> transcricao -> quadro -> QC -> publicacao', async (t) => {
  const { servidor, arquivos, porta } = await sobeServidor();
  t.after(() => servidor.close());
  const base = 'http://127.0.0.1:' + porta;
  process.env.FONTE = 'arquivo';
  process.env.FONTES_ARQUIVO = base + '/fila.json';
  process.env.GEMINI_API_KEY = 'teste';
  process.env.GEMINI_BASE_URL = base;
  process.env.GEMINI_MODEL = 'fake';
  process.env.GITHUB_TOKEN = 'teste';
  process.env.GITHUB_API_BASE = base;
  process.env.GITHUB_REPO = 'teste/teste';
  process.env.CONTAS_IG = 'patoresumida';
  process.env.MAX_POSTOS_POR_CICLO = '5';

  const { executarCiclo } = await import('../src/pipeline.js');
  const relatorio = await executarCiclo();

  assert.equal(relatorio.novos, 1, 'um post novo processado');
  assert.equal(relatorio.erros.length, 0, 'sem erros: ' + JSON.stringify(relatorio.erros));
  assert.equal(relatorio.qc.ok, true, 'QC sem achados: ' + JSON.stringify(relatorio.qc.problemas));
  assert.equal(relatorio.publicados, 1);

  const publicado = JSON.parse(arquivos.get('dados/quadros.json'));
  assert.equal(publicado.length, 1);
  const quadro = publicado[0];
  assert.equal(quadro.q, 'Depressão no adolescente');
  assert.equal(quadro.area, 'Pediatria');
  assert.equal(quadro.ped, true);
  assert.equal(quadro.tipo, 'prescricao');
  assert.match(quadro.ps[0].rx, /1\. Fluoxetina 20 mg\/mL \(gotas\) ------------ 1 frasco/);
  assert.match(quadro.ps[0].rx, /Sig\.: 1 gota = 2 mg\./);
  assert.equal(quadro.or[0].n, 'ATENÇÃO');
  assert.equal(quadro.origem, FIXTURE.permalink);
  assert.match(quadro.fonte, /Instagram @patoresumida/);

  const indice = JSON.parse(arquivos.get('dados/indice.json'));
  assert.equal(indice.length, 1);
  assert.equal(indice[0].q, 'Depressão no adolescente');
  assert.equal(indice[0].n, 1);

  // segundo ciclo: nao deve duplicar o post ja processado
  const relatorio2 = await executarCiclo();
  assert.equal(relatorio2.novos, 0, 'post ja processado nao e duplicado');
  assert.equal(JSON.parse(arquivos.get('dados/quadros.json')).length, 1);
});
