// Vigilancia: classifica falha de credencial/rede/cota e avisa com o caminho
// de recuperacao, para o agente nao ficar parado em silencio.

export function classificarFalha(erro) {
  const m = String(erro || '');
  if (/Bad credentials|401|Invalid OAuth|invalid.*token|Invalid parameter|Unsupported get request/i.test(m)) return 'credencial';
  if (/403|forbidden|Permission/i.test(m)) return 'permissao';
  if (/429|503|quota|high demand/i.test(m)) return 'cota';
  if (/fetch failed|ETIMEDOUT|aborted|network/i.test(m)) return 'rede';
  return 'outro';
}

export function orientacao(tipo) {
  switch (tipo) {
    case 'credencial':
      return 'Token do Meta invalido: reautorize em https://ig-prescricoes.vercel.app/api/auth/meta/start (o fluxo PKCE troca o token sozinho).';
    case 'permissao':
      return 'Permissao negada pelo Instagram: a conta alvo precisa ser Business/Creator e o app precisa da permissao correspondente.';
    case 'cota':
      return 'Cota de visao esgotada: o agente tenta o provedor de reserva e volta no proximo ciclo.';
    case 'rede':
      return 'Falha de rede: o agente tenta de novo no proximo ciclo.';
    default:
      return 'Falha na coleta: ver o relatorio do ciclo.';
  }
}
