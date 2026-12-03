// Pipeline do agente: descubrir -> detectar padrao -> transcrever -> normalizar -> QC -> publicar.
// O estado e gravado a cada post, para o ciclo poder ser retomado sem repetir trabalho.

import { config } from './config.js';
import { coletarPosts } from './fontes/index.js';
import { calcularLimite } from './ritmo.js';
import { classificarFalha, orientacao } from './vigia.js';
import { marcarCotaExpirada, lerCotaExpirada } from './visao.js';
import { transcreverImagem, baixarImagem } from './visao.js';
import { detectarPadrao } from './detectar.js';
import { extrairPost, extrairPrescricoes, normalizarPost } from './normalizar.js';
import { validar } from './validar.js';
import { lerEstado, gravarEstado } from './estado.js';
import { ler, gravar } from './store/index.js';
import { notificar } from './notificar.js';
import { norm } from './util.js';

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

// Prescricoes com o mesmo titulo no mesmo post (etapas de um protocolo) viram
// um quadro so, com os itens encadeados.
function mesclarPorTitulo(quadros) {
  const ordem = [];
  const mapa = new Map();
  for (const q of quadros) {
    const chave = [norm(q.q), q.area, q.ped ? 'p' : 'a'].join('|');
    if (!mapa.has(chave)) {
      mapa.set(chave, q);
      ordem.push(q);
      continue;
    }
    const alvo = mapa.get(chave);
    for (const bloco of q.ps || []) {
      const itens = String(bloco.rx || '').split('\n').filter((l) => l.trim());
      const numerados = itens.map((l) => {
        const m = l.match(/^(\d{1,2})\.\s*(.*)$/);
        return m ? m[2] : l;
      });
      const existentes = (alvo.ps[0] && alvo.ps[0].rx ? String(alvo.ps[0].rx).split('\n') : [])
        .filter((l) => l.trim() && !/^Sig\.:/i.test(l));
      const novos = numerados.filter((l) => !existentes.some((e) => e.replace(/\s+/g, ' ').trim() === l.replace(/\s+/g, ' ').trim()));
      if (!novos.length) continue;
      const rxAtual = String(alvo.ps[0]?.rx || '').trimEnd();
      const proximo = existentes.length + 1;
      const linhas = novos.map((l, k) => (proximo + k) + '. ' + l);
      alvo.ps = alvo.ps.length ? alvo.ps : [{ n: 'Prescrição', rx: '' }];
      alvo.ps[0].rx = (rxAtual ? rxAtual + '\n' : '') + linhas.join('\n');
    }
    for (const bloco of q.or || []) {
      if (!alvo.or.some((b) => b.rx === bloco.rx)) alvo.or.push(bloco);
    }
    if (!alvo.ocr) alvo.ocr = [];
    alvo.ocr = alvo.ocr.concat(q.ocr || []);
  }
  return ordem;
}

// Mesmo quadro clinico em posts diferentes: o item existente absorve a nova
// prescricao como variante (mesma convencao do "tambem em" do PlantaoN).
function fundirNoExistente(novo, catalogo) {
  const chave = (q) => [norm(q.q), q.area, q.ped ? 'p' : 'a'].join('|');
  const alvo = catalogo.quadros.find((x) => chave(x) === chave(novo));
  if (!alvo) return null;
  const rotulo = 'Instagram @' + (novo.autor || '')
    + (novo.data ? ' · ' + String(novo.data).slice(0, 10) : '');
  for (const bloco of novo.ps || []) {
    if (alvo.ps.some((b) => b.rx === bloco.rx)) continue;
    alvo.ps.push({ n: rotulo, rx: bloco.rx });
  }
  for (const bloco of novo.or || []) {
    if (alvo.or.some((b) => b.rx === bloco.rx)) continue;
    alvo.or.push({ n: 'ATENÇÃO · ' + rotulo, rx: bloco.rx });
  }
  alvo.tambem_em = [...new Set([...(alvo.tambem_em || []), novo.origem])];
  // o OCR do post de origem entra na prova anti-alucinacao
  alvo.ocr = [...new Set([...(alvo.ocr || []), ...(novo.ocr || [])])];
  return alvo;
}

function idUnico(id, usados) {
  if (!usados.has(id)) return id;
  let n = 2;
  while (usados.has(id + '-' + n)) n++;
  return id + '-' + n;
}

async function processarPost(post, conta, cfg, prazo) {
  const urls = (post.imagens || []).slice(0, cfg.maxSlidesPorPost);
  if (!urls.length) return { status: 'ignorado', motivo: 'post sem imagens' };
  // os slides do carrossel sao transcritos em paralelo (concurrencia limitada)
  const slides = new Array(urls.length);
  let proximo = 0;
  const worker = async () => {
    while (proximo < urls.length) {
      if (prazo && Date.now() > prazo) {
        const e = new Error('tempo do post esgotado no slide ' + (proximo + 1));
        e.limiteTempo = true;
        throw e;
      }
      const i = proximo++;
      const { buffer, mime } = await baixarImagem(urls[i]);
      const { linhas, itens, provedor } = await transcreverImagem(buffer, mime, cfg, prazo);
      slides[i] = { n: i + 1, linhas, itens: itens || [], provedor };
      if (cfg.ocrPausaMs) await new Promise((r) => setTimeout(r, cfg.ocrPausaMs));
    }
  };
  // quando o provedor principal esta de fora (cota), a reserva sustenta mais paralelismo
  const workers = Math.min(concurrenciaDoCiclo(cfg, lerCotaExpirada() > Date.now()), urls.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));

  // slide sem transcricao = falha de visao: o post nao pode ser descartado como "fora do padrao"
  const falhos = slides.filter((sl) => !sl || !sl.linhas || !sl.linhas.length);
  if (falhos.length) {
    const e = new Error('visao falhou em ' + falhos.length + ' de ' + slides.length + ' slides');
    e.visao = true;
    throw e;
  }
  const det = detectarPadrao(slides);
  if (!det.casa) {
    return { status: 'ignorado', motivo: 'fora do padrão (' + (det.sinais.join(', ') || 'sem sinais') + ')' };
  }
  // um carrossel pode trazer varias prescricoes (uma por slide)
  const prescricoes = extrairPrescricoes(slides);
  if (!prescricoes.length) {
    return { status: 'ignorado', motivo: 'padrao reconhecido mas sem itens de receita' };
  }
  const brutos = prescricoes.map((ext) => normalizarPost(ext, {
    permalink: post.permalink + '#slide-' + ext.slide,
    autor: conta,
    data: post.data,
    fonte: 'Instagram @' + conta,
    ocr: ext.ocr,
    slide: ext.slide,
  }));
  // o mesmo caso pode ocupar varios slides (protocolos em etapas): vira um quadro
  const quadros = mesclarPorTitulo(brutos);
  return { status: 'ok', quadros, sinais: det.sinais, slides: slides.length };
}

// Paralelismo do OCR: com o provedor principal fora de cena, a reserva aguenta mais.
export function concurrenciaDoCiclo(cfg, cotaPausada) {
  const base = Math.max(1, Number(cfg.ocrConcorrencia) || 3);
  return cotaPausada ? base * 2 : base;
}

// Prazo de um post: o menor entre o limite por post e o que sobra da funcao.
export function prazoDoPost(cfg, inicioMs, orcamentoSegundos = 800) {
  const gasto = Math.round((Date.now() - inicioMs) / 1000);
  const restante = Math.max(30, orcamentoSegundos - gasto - 20);
  const porPost = Math.max(30, Number(cfg.postoSegundosMax) || 300);
  return Date.now() + Math.min(porPost, restante) * 1000;
}

export async function executarCiclo(opcoes = {}) {
  const cfg = config();
  const contas = opcoes.contas || cfg.contas;
  const agora = new Date().toISOString();
  const inicio = Date.now();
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
  // a pausa de cota do Gemini sobrevive a partida nova (实例 nova = nova lambda)
  if (estado.cotaExpiradaAte && Number(estado.cotaExpiradaAte) > Date.now()) {
    marcarCotaExpirada(Number(estado.cotaExpiradaAte));
  }
  // o agente regula o proprio ritmo: quantos posts cabe no tempo da funcao
  const limite = Number(opcoes.limite || calcularLimite(estado, cfg));
  relatorio.limite = limite;
  relatorio.teto = Number(cfg.maxPostosPorCiclo) || 1;
  const catalogo = await carregarCatalogo(cfg);
  const porOrigem = new Map(catalogo.quadros.map((q) => [q.origem, q]));
  const usados = new Set(catalogo.quadros.map((q) => q.id));
  const pendentes = {};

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
    if (erro) {
      relatorio.erros.push({ conta, etapa: 'leitura', erro });
      const tipo = classificarFalha(erro);
      if (tipo === 'credencial' || tipo === 'permissao') {
        relatorio.avisos.push(orientacao(tipo));
      }
    }
    relatorio.contas.push({ conta, posts: posts.length });
    for (const post of posts) {
      const chave = post.permalink || post.id;
      if (estado.processados[chave] && !opcoes.reprocessar) {
        relatorio.processados.push({ chave, status: 'ja processado' });
        continue;
      }
      if (relatorio.novos >= limite) break;
      try {
        const r = await processarPost(post, conta, cfg, prazoDoPost(cfg, inicio));
        if (r.status === 'ignorado') {
          estado.ignorados[chave] = { quando: agora, motivo: r.motivo };
          relatorio.ignorados.push({ chave, motivo: r.motivo });
        } else {
          relatorio.postsProcessados = (relatorio.postsProcessados || 0) + 1;
          const ids = [];
          for (const quad of r.quadros) {
            const jaPublicado = porOrigem.get(quad.origem);
            if (jaPublicado) { ids.push(jaPublicado.id); continue; }
            const fundido = fundirNoExistente(quad, catalogo);
            if (fundido) {
              porOrigem.set(quad.origem, fundido);
              ids.push(fundido.id);
              relatorio.fundidos = (relatorio.fundidos || 0) + 1;
              continue;
            }
            quad.id = idUnico(quad.id, usados);
            usados.add(quad.id);
            catalogo.quadros.push(quad);
            porOrigem.set(quad.origem, quad);
            ids.push(quad.id);
            relatorio.novos++;
          }
          relatorio.processados.push({ chave, status: 'novo', ids, sinais: r.sinais });
          // so vira "processado" depois que o catalogo e publicado (QC aprovado)
          pendentes[chave] = { ids, quando: agora, sinais: r.sinais, slides: r.slides };
        }
        delete estado.erros[chave];
      } catch (e) {
        const msg = String(e.message || e).slice(0, 300);
        if (e && e.visao) {
          estado.erros[chave] = { quando: agora, erro: msg };
          relatorio.erros.push({ chave, etapa: 'visao', erro: msg });
        } else if (e && e.limiteTempo) {
          // tempo esgotado: o post fica para o proximo ciclo (nao e erro)
          relatorio.ignorados.push({ chave, motivo: msg });
          estado.ignorados[chave] = { quando: agora, motivo: msg };
        } else {
          estado.erros[chave] = { quando: agora, erro: msg };
          relatorio.erros.push({ chave, erro: msg });
        }
      }
      // checkpoint do ritmo: o agente aprende o tempo mesmo se o ciclo for cortado
      estado.ultimoCiclo = {
        quando: agora,
        fonte: cfg.fonte,
        novos: relatorio.novos,
        total: catalogo.quadros.length,
        publicado: false,
        erros: relatorio.erros.length,
        postsProcessados: relatorio.postsProcessados || 0,
        limite,
        duracaoSegundos: Math.round((Date.now() - inicio) / 1000),
      };
      await salvarEstado();
    }
  }

  catalogo.indice = catalogo.quadros.map(indiceDe);
  const qc = validar(catalogo.indice, catalogo.quadros);
  relatorio.qc = qc;
  if (qc.ok) {
    Object.assign(estado.processados, pendentes);
    try {
      await gravar('quadros.json', JSON.stringify(catalogo.quadros, null, 1), cfg,
        'ig-prescricoes: publica ' + catalogo.quadros.length + ' prescricoes');
      await gravar('indice.json', JSON.stringify(catalogo.indice, null, 1), cfg,
        'ig-prescricoes: atualiza indice');
      relatorio.publicados = catalogo.quadros.length;
    } catch (e) {
      relatorio.publicados = 0;
      const msg = String(e.message || e).slice(0, 300);
      relatorio.erros.push({ etapa: 'publicacao', erro: msg });
      const tipo = classificarFalha(msg);
      if (tipo === 'credencial') {
        relatorio.avisos.push('Gravacao falhou por credencial: o token do GitHub precisa ser trocado no projeto Vercel.');
      }
    }
  }
  estado.ultimoCiclo = {
    quando: agora,
    fonte: cfg.fonte,
    novos: relatorio.novos,
    total: catalogo.quadros.length,
    publicado: qc.ok,
    erros: relatorio.erros.length,
    postsProcessados: relatorio.postsProcessados || 0,
    limite,
    duracaoSegundos: Math.round((Date.now() - inicio) / 1000),
  };
  if (lerCotaExpirada()) estado.cotaExpiradaAte = lerCotaExpirada();
  await salvarEstado();
  await notificar('ig-prescricoes: ciclo concluido',
    'novos: ' + relatorio.novos + ' | total: ' + catalogo.quadros.length
    + ' | QC: ' + (qc.ok ? 'ok' : qc.problemas.length + ' achados')
    + ' | erros: ' + relatorio.erros.length
    + ' | limite: ' + relatorio.limite
    + ' | ' + relatorio.duracaoSegundos + 's'
    + ((relatorio.avisos || []).length ? '\\n' + relatorio.avisos.join('\\n') : ''));
  relatorio.fim = new Date().toISOString();
  relatorio.duracaoSegundos = Math.round((Date.now() - inicio) / 1000);
  relatorio.avisos = [...new Set(relatorio.avisos || [])];
  return relatorio;
}
