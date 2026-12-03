// Ritmo automatico: o agent decide quantos posts processar por ciclo, conforme
// o tempo que o ultimo ciclo levou e quantos erros apareceram. O teto vem do
// ambiente (MAX_POSTOS_POR_CICLO); o agent nunca passa dele.

const ORCAMENTO_SEGUNDOS = 560; // de 800s de funcao: sobra margem

export function calcularLimite(estado, cfg) {
  const teto = Math.max(1, Number(cfg.maxPostosPorCiclo) || 1);
  const ultimo = estado && estado.ultimoCiclo;
  if (!ultimo || !ultimo.duracaoSegundos) return Math.min(2, teto);
  const duracao = Math.max(1, Number(ultimo.duracaoSegundos));
  const posts = Math.max(1, Number(ultimo.postsProcessados) || 1);
  const porMinuto = (posts / duracao) * 60;
  let limite = Math.floor((porMinuto * ORCAMENTO_SEGUNDOS) / 60);
  if (Number(ultimo.erros) > 0) limite = Math.floor(limite / 2);
  return Math.max(1, Math.min(teto, limite));
}

export function descreverRitmo(estado, cfg) {
  const ultimo = estado && estado.ultimoCiclo;
  return {
    limite: calcularLimite(estado, cfg),
    teto: Number(cfg.maxPostosPorCiclo) || 1,
    ultimoCiclo: ultimo ? {
      quando: ultimo.quando,
      posts: ultimo.postsProcessados,
      segundos: ultimo.duracaoSegundos,
      novos: ultimo.novos,
      erros: ultimo.erros,
    } : null,
  };
}
