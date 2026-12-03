// Notificacao opcional (ntfy). Nunca guarda segredos no corpo.

import { config } from './config.js';

export async function notificar(titulo, mensagem, cfg = config()) {
  if (!cfg.ntfyTopic) return { enviado: false, motivo: 'NTFY_TOPIC nao configurado' };
  try {
    const r = await fetch('https://ntfy.sh/' + cfg.ntfyTopic, {
      method: 'POST',
      headers: { title: String(titulo).slice(0, 100), priority: 'default' },
      body: String(mensagem).slice(0, 1500),
    });
    return { enviado: r.ok, status: r.status };
  } catch (e) {
    return { enviado: false, motivo: String(e.message || e).slice(0, 200) };
  }
}
