// Estado do agente: quais posts ja foram vistos e o resultado de cada um.

import { ler, gravar } from './store/index.js';
import { config } from './config.js';

export const ESTADO_VAZIO = {
  versao: 1,
  processados: {},
  ignorados: {},
  erros: {},
  ultimoCiclo: null,
  atualizadoEm: null,
};

export async function lerEstado(cfg = config()) {
  const bruto = await ler('estado.json', cfg);
  if (!bruto) return { ...ESTADO_VAZIO, processados: {}, ignorados: {}, erros: {} };
  try {
    const j = JSON.parse(bruto);
    return { ...ESTADO_VAZIO, ...j, processados: j.processados || {}, ignorados: j.ignorados || {}, erros: j.erros || {} };
  } catch {
    return { ...ESTADO_VAZIO, processados: {}, ignorados: {}, erros: {} };
  }
}

export async function gravarEstado(estado, cfg = config()) {
  const payload = { ...estado, atualizadoEm: new Date().toISOString() };
  await gravar('estado.json', JSON.stringify(payload, null, 2), cfg, 'ig-prescricoes: atualiza estado');
  return payload;
}
