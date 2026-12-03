# ig-prescricoes

Agente que lê carrosséis de prescrição do Instagram (o padrão "Rp/" do @patoresumida e de
perfis que usam o mesmo molde), transcreve os slides, normaliza no schema do **PlantãoN** e
serve o resultado por HTTP e por MCP.

Projeto isolado: **não altera o PlantãoN nem o projeto `instagram-mcp`**. O PlantãoN consome
este serviço pela URL do catálogo ou pelo endpoint MCP.

## Fluxo

```
fonte (Instagram)  ->  OCR (visao)  ->  deteccao do padrao  ->  parse deterministico
                     ->  normalizacao (schema PlantaoN)  ->  QC  ->  catalogo publicado
```

1. **Fonte** — `graph` (Graph API do Meta, Instagram Business Discovery), `apify` ou `arquivo`
   (fila manual com as URLs das imagens).
2. **OCR** — a visao (Gemini ou Ollama) so transcreve o texto do slide, linha a linha. **Nao
   inventa estrutura**: todo o parsing e deterministico, em `src/normalizar.js`.
3. **Deteccao do padrao** — `src/detectar.js` exige o conjunto de marcas do molde: `Rp/`,
   "assinatura e carimbo", "antecedente", "caso clinico". Post que nao bate e ignorado.
4. **Normalizacao** — vira um quadro no schema do PlantãoN: `{id, q, area, tags, pop, ps[],
   alta[], ev[], or[], ped, tipo, fonte}`, mais os campos de proveniencia (`origem`, `autor`,
   `base`, `especialidade`, `antecedentes`, `idadePeso`, `casoClinico`).
5. **QC** — `src/validar.js` porta as regras do `scripts/qa_dados.py` do PlantãoN. **So publica
   com zero achados.**
6. **Publicacao** — o catalogo vai para `dados/quadros.json` e `dados/indice.json` no repositorio
   do projeto (GitHub) ou no Vercel Blob.

## O texto da prescricao e preservado

As doses, posologias e quantidades entram como o medico escreveu, no mesmo formato do app:
```
1. Fluoxetina 20 mg/mL (gotas) ------------ 1 frasco
Sig.: 1 gota = 2 mg. Semana 1: 5 gotas (10 mg) pela manhã.
```
O separador de 12 tracos e o mesmo que o renderer do PlantãoN usa para o pontilhado.

## Endpoints

| Rota | O que faz |
| --- | --- |
| `GET /api/catalog` | catalogo completo (`quadros` + `indice`); `?formato=indice` so o indice |
| `GET /api/status` | saude: credenciais, tamanho do catalogo, ultimo ciclo, erros |
| `POST /api/ingest` | roda o ciclo de coleta (exige `Authorization: Bearer <CRON_SECRET>`) |
| `POST /api/fontes` | enfileira um post manualmente (exige `Bearer <ADMIN_TOKEN>`) |
| `POST /mcp` | servidor MCP (Streamable HTTP) com as ferramentas de leitura |

### Ferramentas MCP

- `prescricoes_listar` — lista por area clinica e faixa (pediatrica/adulta).
- `prescricoes_buscar` — busca por termo clinico (todos os termos precisam casar).
- `prescricoes_detalhe` — prescricao completa, com antecedentes, caso clinico e atencao.
- `prescricoes_fontes` — proveniencia: autor do post, link do carrossel e referencia citada.
- `ingestao_status` — estado da coleta automatica.

Todas sao somente leitura.

## Variaveis de ambiente

```
FONTE=graph | apify | arquivo
CONTAS_IG=patoresumida

META_ACCESS_TOKEN=      # Graph API: token de longa duracao
META_USER_ID=           # id do usuario IG que faz a descoberta
APIFY_TOKEN=
FONTES_ARQUIVO=         # JSON com as imagens dos posts (fonte=arquivo)

GEMINI_API_KEY=         # visao (recomendado)
GEMINI_MODEL=gemini-2.5-flash
OLLAMA_API_KEY=
OLLAMA_BASE_URL=https://ollama.com
OLLAMA_MODEL=

GITHUB_TOKEN=           # permissao contents:write no repo do catalogo
GITHUB_REPO=joaofilhosm/ig-prescricoes
GITHUB_BRANCH=main
BLOB_READ_WRITE_TOKEN=  # alternativa ao GitHub

CRON_SECRET=
ADMIN_TOKEN=
NTFY_TOPIC=
```

## Rodar local

```bash
npm install
npm test            # 22 testes, incluindo o de ponta a ponta
npm run check:catalogo
vercel dev
```

## Regras herdadas do PlantãoN

- Area e clinica, nunca o documento de origem; a taxonomia e a mesma do app.
- Item pediatrico vive na area `Pediatria` (como na base curada). A especialidade
  (ex.: "Psiquiatria") continua no campo `especialidade`, nas tags e no titulo do bloco.
- O QC precisa sair com zero achados para o catalogo ser publicado.
- Toda prescricao guarda a proveniencia: autor do post, link do carrossel e a referencia
  bibliografica citada no slide (`Baseado em ...`).

## Licenca de uso do conteudo

O material transcrito e de outro profissional. Por isso o catalogo guarda **proveniencia
completa** (autor, permalink, referencia) e nao reproduz a assinatura nem o carimbo do slide
original: o conteudo clinico entra no formato do PlantaoN, com a fonte declarada.

## Estado atual (2026-12-03)

- Publicado em https://ig-prescricoes.vercel.app (projeto Vercel ig-prescricoes, time jsdmf).
- Catalogo em github.com/joaofilhosm/ig-prescricoes-catalogo (publico). O codigo fica em github.com/joaofilhosm/ig-prescricoes.
- **Validado de ponta a ponta em producao**: um slide real do @patoresumida entrou pela fila manual, foi transcrito (Gemini 3.5 Flash), reconhecido pelo molde, convertido em quadro, passou no QC sem achados e foi publicado no catalogo, que passou a responder em /api/catalog e pelo MCP (prescricoes_buscar). O item de teste foi removido depois, para o catalogo comecar limpo.
- **Falta um valor: META_ACCESS_TOKEN** (token de longa duracao do Graph API da conta @joaosmfilho). Sem ele o agente nao consegue enumerar os posts do @patoresumida: o instagram-mcp so le a conta conectada, e o Instagram bloqueia leitura sem login. Com o token, a fonte graph (Instagram Business Discovery) faz a coleta sozinha.
- Enquanto isso, a fila manual (POST /api/fontes) permite backfill pontual de qualquer post cujas URLs de imagem estejam disponiveis.

### Como o token do Graph entra

1. Em https://developers.facebook.com/tools/explorer, escolher o app do instagram-mcp e o usuario @joaosmfilho.
2. Pedir as permissoes instagram_basic, pages_read_engagement e business_management.
3. Gerar o token de longa duracao e configurar:

    vercel env add META_ACCESS_TOKEN --value <token> --sensitive --environment production \
      --project ig-prescricoes --scope jsdmf
    vercel env add META_USER_ID --value 17841479768536394 --sensitive --environment production \
      --project ig-prescricoes --scope jsdmf
    vercel deploy --prod --yes --scope jsdmf

Depois disso o cron diario (/api/ingest, 09:17 UTC) coleta, transcreve, valida e publica sem intervencao.

## Notas de operacao

- Mudanca de variavel de ambiente so vale a partir do proximo deploy.
- O Gemini entra em 503 com frequencia no cota gratuita: a visao tenta o modelo principal e depois os de reserva (GEMINI_FALLBACKS), com novas tentativas. Um post que falhe fica registrado em estado.json e e refeito no ciclo seguinte.
- O token do GitHub usado pelo agente (GITHUB_TOKEN) e um PAT com contents:write no repo do catalogo. Troque-o periodicamente.

## Autorizacao do Meta (PKCE, feita uma vez)

O projeto tem o fluxo OAuth pronto, com PKCE e callback proprio:

- `GET /api/auth/meta/start` devolve a URL de autorizacao (tambem aceita `?redirecionar=1` e `?escopo=devtools`).
- `GET /api/auth/meta/callback` troca o codigo pelo token e grava **cifrado** em `dados/meta-token.json`.

Para registrar o redirect URI no app Meta (uma vez):

1. Abrir https://developers.facebook.com/apps/1230464888924332
2. Facebook Login > Configuracoes > Valid OAuth Redirect URIs
3. Adicionar `https://ig-prescricoes.vercel.app/api/auth/meta/callback`
4. Abrir https://ig-prescricoes.vercel.app/api/auth/meta/start?redirecionar=1 e aprovar o consentimento.

Depois disso o cron diario coleta o @patoresumida sozinho. Para o MCP oficial da Meta
(https://mcp.facebook.com/devtools), use `?escopo=devtools` na autorizacao e o cliente
`scripts/devtools-mcp.mjs`.

O token curto (1 hora) vira token de longa duracao (60 dias) quando `META_APP_SECRET` esta
configurado no projeto; sem ele, o ciclo continua funcionando, mas o token precisa ser renovado.

## Estado real (2026-12-03, depois da autorizacao)

- **Token do Meta obtained**: autorizacao PKCE feita em `/api/auth/meta/start` -> `/api/auth/meta/callback`.
  O token fica cifrado (AES-256-GCM) em `dados/meta-token.json` no repo do catalogo.
- **Leitura funcionando**: `business_discovery` devolve os posts do @patoresumida (50 por pagina, com paginacao).
- **Um carrossel pode ter varias prescricoes**: cada slide do molde e uma prescricao. O agente
  segmenta por slide e publica um quadro por receita (o post de 9 receitas virou 9 quadros).
- **Rotacao de chaves do Gemini**: `GEMINI_API_KEYS` (3 chaves) em rodizio, com modelos de reserva,
  porque a cota gratuita entra em 503 com frequencia.
- **Cron**: `/api/ingest` a cada 2 horas (09:13 e 11:13,Horario de Fortaleza: 06:13 e 08:13).
- **QC**: 13 regras; so publica com zero achados (inclui trava anti-alucinacao: cada item da receita
  precisa existir literalmente no OCR do slide).

### Estrutura de um quadro publicado

```json
{
  "id": "agitacao-grave",
  "q": "Agitação grave",
  "area": "Psiquiatria",
  "ped": false,
  "tipo": "prescricao",
  "ps": [{ "n": "Psiquiatria · IM · CONTENÇÃO QUÍMICA",
           "rx": "1. Haloperidol 5 mg/mL ------------ 1 ampola\nSig.: 5 mg (1 mL) IM." }],
  "or": [{ "n": "ATENÇÃO", "rx": "Evitar haloperidol em intoxicação por estimulante..." }],
  "origem": "https://www.instagram.com/p/DgWMSaxJc9a/#slide-1",
  "autor": "patoresumida",
  "base": "ABP, Agitação Psicomotora, 2019 · NICE",
  "ocr": ["...linhas brutas do slide..."]
}
```

## Perfis monitorados

O agente le qualquer conta IG que o token conseguir alcancar via `business_discovery`
(precisa ser conta Business ou Creator). Hoje:

| Conta | Perfil | Observacao |
| --- | --- | --- |
| `patoresumida` | Patologia Resumida | molde com `Rp/`, assinatura e carimbo |
| `oguiadeprescricao` | GPMED - O Guia de Prescricao Medica | casos clinicos em carrossel |
| `medroutebr` | MEDRoute - Sua Rota na Medicina | casos em carrossel |
| `fococlinico` | Foco Clinico - Medicina na Pratica | carrossel sem legenda |

Para incluir outra conta: `vercel env add CONTAS_IG --value 'conta1,conta2' ...`.

## O que o agente aprendeu com esses perfis

- Um carrossel pode trazer **varias prescricoes** (uma por slide): o post de 9 receitas virou 9 quadros.
- O mesmo caso pode ocupar **varios slides** (protocolo em etapas): esses viram um quadro so, com os itens encadeados.
- O mesmo quadro pode aparecer em **posts diferentes**: o item existente absorve a nova prescricao como variante
  (mesma convencao do `tambem em` do PlantaoN), sem duplicar titulo.
- Ha variantes de molde sem `assinatura e carimbo` e sem `ANTECEDENTE`: o detector aceita quando o conjunto
  de sinais ainda identifica receita (`Rp/`, caso clinico, `Sig.`, `baseado em`).
- O QC trava a publicacao se sobrar qualquer achado, e o post **nao** e marcado como processado:
  o ciclo seguinte tenta de novo.

## Duas fontes de visao (o agente nao para quando uma cota acaba)

A cadeia de OCR e: **Gemini (3 chaves em rodizio) -> MiniMax -> Ollama** (este ultimo so com modelo com visao).

- O Gemini e o provedor principal: `GEMINI_API_KEYS` (3 chaves) em rodizio + modelos de reserva.
  A cota gratuita devolve 503/429 com frequencia, e o post **nao** fica marcado como processado: volta no ciclo seguinte.
- O MiniMax (`MINIMAX_API_KEY`, modelo `MiniMax-M3.1-Flash`) e a reserva: ~60 s por slide, JSON limpo.
  O parser foi feito para aceitar os dois estilos de transcricao (rotulo colado no valor, como o Gemini devolve,
  e rotulo em linha propria, como o MiniMax devolve) - os dois estao em `testes/fixtures/`.

### Pausa de cota

Quando o Gemini devolve 429/503 em todos os modelos, o agente marca uma pausa de 10 minutos e vai
direto para o provedor de reserva (MiniMax). Sem isso, cada slide queimava ~5 min tentando o Gemini
antes de cair no reserva, e o ciclo estourava o limite de duracao da funcao.
