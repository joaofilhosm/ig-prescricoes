// Inicia a autorizacao OAuth do Meta (PKCE). O link devolvido leva o usuario
// a tela de consentimento da Meta; depois o callback troca o codigo pelo token.

import crypto from 'node:crypto';
import { config as appConfig } from '../../../src/config.js';

export const config = { maxDuration: 30 };

export const ESCOPOS = {
  ig: 'instagram_basic,instagram_manage_insights,pages_show_list,pages_read_engagement,business_management',
  devtools: 'developer_tools_mcp_app_read,developer_tools_mcp_app_management,business_management',
};

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export default async function handler(req, res) {
  const cfg = appConfig();
  const appId = cfg.metaAppId || '1230464888924332';
  const redirectUri = cfg.publicUrl.replace(/\/$/, '') + '/api/auth/meta/callback';
  const perfil = (req.query && req.query.escopo) || 'ig';
  const escopo = ESCOPOS[perfil] || ESCOPOS.ig;

  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = b64url(crypto.randomBytes(16));

  // cookie httpOnly com o verifier e o state (assinado)
  const payload = JSON.stringify({ v: verifier, s: state, exp: Date.now() + 900000 });
  const sig = crypto.createHmac('sha256', cfg.cronSecret || 'ig-prescricoes').update(payload).digest('base64url');
  const cookie = 'meta_oauth=' + Buffer.from(payload).toString('base64url') + '.' + sig;

  const url = 'https://www.facebook.com/v27.0/dialog/oauth'
    + '?client_id=' + encodeURIComponent(appId)
    + '&redirect_uri=' + encodeURIComponent(redirectUri)
    + '&response_type=code'
    + '&scope=' + encodeURIComponent(escopo)
    + '&state=' + encodeURIComponent(state)
    + '&code_challenge=' + encodeURIComponent(challenge)
    + '&code_challenge_method=S256';

  res.setHeader('Set-Cookie', cookie + '; Path=/api/auth/meta; HttpOnly; Secure; Max-Age=900; SameSite=Lax');
  if (req.query && req.query.redirecionar) {
    return res.redirect(302, url);
  }
  return res.json({ url, escopo, redirectUri, perfil });
}
