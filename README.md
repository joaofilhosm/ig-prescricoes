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
