// Configuracao central: nomes das variaveis e limites do agente.
// Nenhum segredo vive no codigo; tudo vem do ambiente da Vercel.

export const AREAS_CANONICAS = [
  'Cardio, neuro e emergência',
  'Diluições e infusão',
  'Documentos e modelos',
  'Dor e musculoesquelético',
  'Gastro',
  'Material de consulta',
  'Pediatria',
  'Pele e alergia',
  'Posto de saúde — crônicos e rotina',
  'Psiquiatria',
  'Respiratório e ORL',
  'UTI e sala vermelha',
  'Uro, gineco e IST',
];

export function env(nome, padrao = '') {
  const v = process.env[nome];
  return v === undefined || v === '' ? padrao : v;
}

export function config() {
  return {
    fonte: env('FONTE', detectFonte()),
    contas: env('CONTAS_IG', 'patoresumida').split(',').map((s) => s.trim()).filter(Boolean),
    metaToken: env('META_ACCESS_TOKEN'),
    metaAppId: env('META_APP_ID', '1230464888924332'),
    metaAppSecret: env('META_APP_SECRET'),
    metaUserId: env('META_USER_ID'),
    graphVersion: env('META_GRAPH_VERSION', 'v21.0'),
    apifyToken: env('APIFY_TOKEN'),
    apifyActor: env('APIFY_ACTOR', 'apify/instagram-scraper'),
    arquivo: env('FONTES_ARQUIVO'),
    geminiKey: env('GEMINI_API_KEY'),
    geminiKeys: env('GEMINI_API_KEYS', env('GEMINI_API_KEY')).split(',').map((k) => k.trim()).filter(Boolean),
    ollamaVisao: env('OLLAMA_VISAO') === '1',
    minimaxKey: env('MINIMAX_API_KEY'),
    minimaxBase: env('MINIMAX_BASE_URL', 'https://api.minimax.io'),
    minimaxModel: env('MINIMAX_MODEL', 'MiniMax-M3.1-Flash'),
    minimaxTimeoutMs: Number(env('MINIMAX_TIMEOUT_MS', '180000')),
    geminiBase: env('GEMINI_BASE_URL', 'https://generativelanguage.googleapis.com'),
    geminiModel: env('GEMINI_MODEL', 'gemini-3.5-flash'),
    geminiFallbacks: env('GEMINI_FALLBACKS', 'gemini-3.7-flash,gemini-3.6-flash,gemini-3.5-flash-lite').split(',').map((s) => s.trim()).filter(Boolean),
    ollamaKey: env('OLLAMA_API_KEY'),
    ollamaBase: env('OLLAMA_BASE_URL', 'https://ollama.com'),
    ollamaModel: env('OLLAMA_MODEL', 'gpt-oss:120b'),
    githubToken: env('GITHUB_TOKEN'),
    githubApiBase: env('GITHUB_API_BASE', 'https://api.github.com'),
    githubRawBase: env('GITHUB_RAW_BASE', 'https://raw.githubusercontent.com'),
    githubRepo: env('GITHUB_REPO', 'joaofilhosm/ig-prescricoes'),
    githubBranch: env('GITHUB_BRANCH', 'main'),
    blobToken: env('BLOB_READ_WRITE_TOKEN'),
    cronSecret: env('CRON_SECRET'),
    adminToken: env('ADMIN_TOKEN'),
    ntfyTopic: env('NTFY_TOPIC'),
    publicUrl: env('PUBLIC_URL', 'http://localhost:3000'),
    maxPostosPorCiclo: Number(env('MAX_POSTOS_POR_CICLO', '8')),
    maxSlidesPorPost: Number(env('MAX_SLIDES_POR_POST', '14')),
    ocrConcorrencia: Number(env('OCR_CONCORRENCIA', '2')),
    ocrPausaMs: Number(env('OCR_PAUSA_MS', '400')),
    postoSegundosMax: Number(env('POSTO_SEGUNDOS_MAX', '300')),
   Verbose: false,
  };
}

function detectFonte() {
  if (env('META_ACCESS_TOKEN')) return 'graph';
  if (env('APIFY_TOKEN')) return 'apify';
  if (env('FONTES_ARQUIVO')) return 'arquivo';
  return 'nenhuma';
}

export function fonteDisponivel(c = config()) {
  if (c.fonte === 'graph') return Boolean(c.metaToken && c.metaUserId);
  if (c.fonte === 'apify') return Boolean(c.apifyToken);
  if (c.fonte === 'arquivo') return Boolean(c.arquivo);
  return false;
}

export function visaoDisponivel(c = config()) {
  return Boolean(c.geminiKey || c.ollamaKey);
}

export function armazenamentoDisponivel(c = config()) {
  return Boolean(c.githubToken || c.blobToken);
}
