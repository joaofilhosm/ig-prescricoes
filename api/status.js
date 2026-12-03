import { config as appConfig, fonteDisponivel, visaoDisponivel, armazenamentoDisponivel } from '../src/config.js';
import { lerEstado } from '../src/estado.js';
import { lerToken } from '../src/meta-token.js';
import { descreverRitmo } from '../src/ritmo.js';
import { ler } from '../src/store/index.js';

export const config = { maxDuration: 30 };

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ erro: 'use GET' });
  const cfg = appConfig();
  const estado = await lerEstado(cfg).catch(() => null);
  const tokenMeta = await lerToken(cfg).catch(() => '');
  let catalogo = { quadros: [], indice: [] };
  try {
    const bq = await ler('quadros.json', cfg);
    const bi = await ler('indice.json', cfg);
    catalogo = { quadros: bq ? JSON.parse(bq) : [], indice: bi ? JSON.parse(bi) : [] };
  } catch (e) {
    catalogo.erro = String(e.message || e).slice(0, 200);
  }
  res.json({
    ok: true,
    servico: 'ig-prescricoes',
    fonte: cfg.fonte,
    contas: cfg.contas,
    credenciais: {
      leitura: Boolean(tokenMeta && cfg.metaUserId),
      tokenMeta: Boolean(tokenMeta),
      visao: visaoDisponivel(cfg),
      armazenamento: armazenamentoDisponivel(cfg),
      leituraAnônima: Boolean(cfg.githubRepo) && !cfg.githubToken,
    },
    catalogo: {
      itens: (catalogo.quadros || []).length,
      indice: (catalogo.indice || []).length,
    },
    ritmo: descreverRitmo(estado, cfg),
    estado: estado ? {
      ultimoCiclo: estado.ultimoCiclo,
      processados: Object.keys(estado.processados || {}).length,
      ignorados: Object.keys(estado.ignorados || {}).length,
      erros: Object.keys(estado.erros || {}).length,
      atualizadoEm: estado.atualizadoEm,
    } : null,
  });
}
