import { config as appConfig } from '../src/config.js';
import { ler } from '../src/store/index.js';

export const config = { maxDuration: 30 };

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ erro: 'use GET' });
  const cfg = appConfig();
  const formato = (req.query && req.query.formato) || 'completo';
  try {
    if (formato === 'indice') {
      const bi = await ler('indice.json', cfg);
      return res.json(bi ? JSON.parse(bi) : []);
    }
    const [bq, bi] = await Promise.all([ler('quadros.json', cfg), ler('indice.json', cfg)]);
    return res.json({
      quadros: bq ? JSON.parse(bq) : [],
      indice: bi ? JSON.parse(bi) : [],
    });
  } catch (e) {
    return res.status(500).json({ erro: String(e.message || e).slice(0, 300) });
  }
}
