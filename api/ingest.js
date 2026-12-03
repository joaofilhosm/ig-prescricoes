import { config as appConfig } from '../src/config.js';
import { executarCiclo } from '../src/pipeline.js';

export const config = { maxDuration: 300 };

function autorizado(req, cfg) {
  const h = String(req.headers.authorization || '');
  const bearer = h.replace(/^Bearer\s+/i, '').trim();
  if (cfg.cronSecret && bearer === cfg.cronSecret) return true;
  if (cfg.adminToken && bearer === cfg.adminToken) return true;
  return false;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ erro: 'use POST' });
  const cfg = appConfig();
  if (!autorizado(req, cfg)) {
    return res.status(401).json({ erro: 'informe Authorization: Bearer <CRON_SECRET>' });
  }
  const corpo = req.body && typeof req.body === 'object' ? req.body : {};
  try {
    const relatorio = await executarCiclo({
      limite: corpo.limite ? Number(corpo.limite) : undefined,
      contas: Array.isArray(corpo.contas) ? corpo.contas : undefined,
      reprocessar: Boolean(corpo.reprocessar),
    });
    return res.json(relatorio);
  } catch (e) {
    return res.status(500).json({ erro: String(e.message || e).slice(0, 500) });
  }
}
