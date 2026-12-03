// Callback do OAuth do Meta: troca o codigo pelo token, guarda cifrado no repo
// e devolve o estado da autorizacao.

import crypto from 'node:crypto';
import { config as appConfig } from '../../../src/config.js';
import { gravarToken } from '../../../src/meta-token.js';

export const config = { maxDuration: 30 };

function lerCookie(req, nome) {
  const bruto = String(req.headers.cookie || '');
  for (const parte of bruto.split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) return decodeURIComponent(v.join('='));
  }
  return '';
}

export default async function handler(req, res) {
  const cfg = appConfig();
  const query = req.query || {};
  const appId = cfg.metaAppId || '1230464888924332';
  const redirectUri = cfg.publicUrl.replace(/\/$/, '') + '/api/auth/meta/callback';

  if (query.error) {
    return res.status(400).json({ ok: false, erro: query.error, descricao: query.error_description || '' });
  }
  if (!query.code) {
    return res.status(400).json({ ok: false, erro: 'sem codigo de autorizacao' });
  }

  const cookie = lerCookie(req, 'meta_oauth');
  if (!cookie) return res.status(400).json({ ok: false, erro: 'sessao de autorizacao expirada (cookie ausente)' });
  const [b64, sig] = cookie.split('.');
  const payload = Buffer.from(b64, 'base64url').toString('utf8');
  const esperado = crypto.createHmac('sha256', cfg.cronSecret || 'ig-prescricoes').update(payload).digest('base64url');
  if (sig !== esperado) return res.status(400).json({ ok: false, erro: 'cookie invalido' });
  const dados = JSON.parse(payload);
  if (dados.exp < Date.now()) return res.status(400).json({ ok: false, erro: 'sessao expirada' });
  if (dados.s !== query.state) return res.status(400).json({ ok: false, erro: 'state nao confere' });

  const r = await fetch('https://graph.facebook.com/v27.0/oauth/access_token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: appId,
      redirect_uri: redirectUri,
      code: String(query.code),
      code_verifier: dados.v,
    }).toString(),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    return res.status(400).json({ ok: false, erro: 'troca de token falhou', detalhe: j });
  }

  const expiraEm = j.expires_in ? new Date(Date.now() + Number(j.expires_in) * 1000).toISOString() : null;
  await gravarToken(j.access_token, expiraEm, cfg);

  // tenta virar o token em um de longa duracao (precisa do app secret)
  let longo = null;
  if (cfg.metaAppSecret) {
    const r2 = await fetch('https://graph.facebook.com/v27.0/oauth/access_token'
      + '?grant_type=fb_exchange_token&client_id=' + encodeURIComponent(appId)
      + '&client_secret=' + encodeURIComponent(cfg.metaAppSecret)
      + '&fb_exchange_token=' + encodeURIComponent(j.access_token));
    const j2 = await r2.json().catch(() => ({}));
    if (j2.access_token) {
      const exp2 = j2.expires_in ? new Date(Date.now() + Number(j2.expires_in) * 1000).toISOString() : null;
      await gravarToken(j2.access_token, exp2, cfg);
      longo = exp2;
    }
  }

  res.setHeader('Set-Cookie', 'meta_oauth=; Path=/api/auth/meta; HttpOnly; Secure; Max-Age=0');
  return res.json({
    ok: true,
    token: 'guardado (cifrado) no repo do catalogo',
    expiraEm,
    tokenLongoDuracao: longo,
    aviso: longo ? null : 'Token curto: para o cron diario, use um token de longa duracao (META_APP_SECRET) ou autorize pelo MCP da Meta.',
  });
}
