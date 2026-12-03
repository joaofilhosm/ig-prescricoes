// Pipeline do agente: descubrir -> detectar padrao -> transcrever -> normalizar -> QC -> publicar.
// O estado e gravado a cada post, para o ciclo poder ser retomado sem repetir trabalho.

import { config } from './config.js';
import { coletarPosts } from './fontes/index.js';
import { transcreverImagem, baixarImagem } from './visao.js';
import { detectarPadrao } from './detectar.js';
import { extrairPost, extrairPrescricoes, normalizarPost } from './normalizar.js';
import { validar } from './validar.js';
import { lerEstado, gravarEstado } from './estado.js';
import { ler, gravar } from './store/index.js';
import { notificar } from './notificar.js';

export function indiceDe(q) {
  return {
    id: q.id,
    q: q.q,
    area: q.area,
    ped: Boolean(q.ped),
    tipo: q.tipo || 'quadro',
    n: (q.ps || []).length,
    a: (q.alta || []).length,
    e: (q.ev || []).length,
    doc: q.doc || 'Prescrição (Instagram)',
    fonte: q.fonte || 'Instagram',
    n_fontes: q.n_fontes || 1,
    tags: q.tags || '',
  };
}

async function carregarCatalogo(cfg) {
  const bq = await ler('quadros.json', cfg);
  const bi = await ler('indice.json', cfg);
  return {
    quadros: bq ? JSON.parse(bq) : [],
    indice: bi ? JSON.parse(bi) : [],
  };
}

function idUnico(id, usados) {
  if (!usados.has(id)) return id;
  let n = 2;
  while (usados.has(id + '-' + n)) n++;
  return id + '-' + n;
}

async function processarPost(post, conta, cfg) {
  const urls = (post.imagens || []).slice(0, cfg.maxSlidesPorPost);
  if (!urls.length) return { status: 'ignorado', motivo: 'post sem imagens' };
  // os slides do carrossel sao transcritos em paralelo (concurrencia limitada)
  const slides = new Array(urls.length);
  let proximo = 0;
  const worker = async () => {
    while (proximo < urls.length) {
      const i = proximo++;
      const { buffer, mime } = await baixarImagem(urls[i]);
      const { linhas, itens, provedor } = await transcreverImagem(buffer, mime, cfg);
      slides[i] = { n: i + 1, linhas, itens: itens || [], provedor };
    }
  };
  const workers = Math.min(Number(cfg.ocrConcorrencia || 4), urls.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  const det = detectarPadrao(slides);
  if (!det.casa) {
    return { status: 'ignorado', motivo: 'fora do padrão (' + (det.sinais.join(', ') || 'sem sinais') + ')' };
  }
  // um carrossel pode trazer varias prescricoes (uma por slide)
  const prescricoes = extrairPrescricoes(slides);
  if (!prescricoes.length) {
    return { status: 'ignorado', motivo: 'padrao reconhecido mas sem itens de receita' };
  }
  const quadros = prescricoes.map((ext) => normalizarPost(ext, {
    permalink: post.permalink + '#slide-' + ext.slide,
    autor: conta,
    data: post.data,
    fonte: 'Instagram @' + conta,
    ocr: ext.ocr,
    slide: ext.slide,
  }));
  return { status: 'ok', quadros, sinais: det.sinais, slides: slides.length };
}

export async function executarCiclo(opcoes = {}) {
  const cfg = config();
  const limite = Number(opcoes.limite || cfg.maxPostosPorCiclo);
  const contas = opcoes.contas || cfg.contas;
  const agora = new Date().toISOString();
  const relatorio = {
    inicio: agora,
    fonte: cfg.fonte,
    contas: [],
    processados: [],
    ignorados: [],
    novos: 0,
    publicados: 0,
    qc: null,
    erros: [],
    avisos: [],
  };
  const estado = await lerEstado(cfg);
  const catalogo = await carregarCatalogo(cfg);
  const porOrigem = new Map(catalogo.quadros.map((q) => [q.origem, q]));
  const usados = new Set(catalogo.quadros.map((q) => q.id));

  // Falha ao gravar o estado nao pode derrubar o ciclo.
  const salvarEstado = async () => {
    try {
      await gravarEstado(estado, cfg);
    } catch (e) {
      const msg = 'estado nao salvo: ' + String(e.message || e).slice(0, 200);
      if (!relatorio.avisos.includes(msg)) relatorio.avisos.push(msg);
    }
  };

  for (const conta of contas) {
    const { posts, erro } = await coletarPosts(conta, cfg);
    if (erro) relatorio.erros.push({ conta, etapa: 'leitura', erro });
    relatorio.contas.push({ conta, posts: posts.length });
    for (const post of posts) {
      const chave = post.permalink || post.id;
      if (estado.processados[chave] && !opcoes.reprocessar) {
        relatorio.processados.push({ chave, status: 'ja processado' });
        continue;
      }
      if (relatorio.novos >= limite) break;
      try {
        const r = await processarPost(post, conta, cfg);
        if (r.status === 'ignorado') {
          estado.ignorados[chave] = { quando: agora, motivo: r.motivo };
          relatorio.ignorados.push({ chave, motivo: r.motivo });
        } else {
          const ids = [];
          for (const quad of r.quadros) {
            const existente = porOrigem.get(quad.origem);
            if (existente) { ids.push(existente.id); continue; }
            quad.id = idUnico(quad.id, usados);
            usados.add(quad.id);
            catalogo.quadros.push(quad);
            porOrigem.set(quad.origem, quad);
            ids.push(quad.id);
            relatorio.novos++;
          }
          relatorio.processados.push({ chave, status: 'novo', ids, sinais: r.sinais });
          estado.processados[chave] = { ids, quando: agora, sinais: r.sinais, slides: r.slides };
        }
        delete estado.erros[chave];
      } catch (e) {
        const msg = String(e.message || e).slice(0, 300);
        estado.erros[chave] = { quando: agora, erro: msg };
        relatorio.erros.push({ chave, erro: msg });
      }
      await salvarEstado();
    }
  }

  catalogo.indice = catalogo.quadros.map(indiceDe);
  const qc = validar(catalogo.indice, catalogo.quadros);
  relatorio.qc = qc;
  if (qc.ok) {
    try {
      await gravar('quadros.json', JSON.stringify(catalogo.quadros, null, 1), cfg,
        'ig-prescricoes: publica ' + catalogo.quadros.length + ' prescricoes');
      await gravar('indice.json', JSON.stringify(catalogo.indice, null, 1), cfg,
        'ig-prescricoes: atualiza indice');
      relatorio.publicados = catalogo.quadros.length;
    } catch (e) {
      relatorio.publicados = 0;
      relatorio.erros.push({ etapa: 'publicacao', erro: String(e.message || e).slice(0, 300) });
    }
  }
  estado.ultimoCiclo = {
    quando: agora,
    fonte: cfg.fonte,
    novos: relatorio.novos,
    total: catalogo.quadros.length,
    publicado: qc.ok,
    erros: relatorio.erros.length,
  };
  await salvarEstado();
  await notificar('ig-prescricoes: ciclo concluido',
    'novos: ' + relatorio.novos + ' | total: ' + catalogo.quadros.length
    + ' | QC: ' + (qc.ok ? 'ok' : qc.problemas.length + ' achados')
    + ' | erros: ' + relatorio.erros.length);
  relatorio.fim = new Date().toISOString();
  return relatorio;
}
