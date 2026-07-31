# empreendAI

Agente de IA para microempreendedores brasileiros (ambulantes, vendedores autônomos, donos de pequenos negócios). O usuário conversa em linguagem natural; o agente entende a intenção, escolhe a ferramenta certa e executa tarefas financeiras reais — registrar uma venda, consultar o estoque, calcular indicadores, simular um cenário de preço.

Não é um chatbot. É um agente que age sobre dados reais do negócio, com rastro auditável de cada decisão (qual especialista atendeu, qual tool foi chamada, com quais argumentos).

Projeto de portfólio para uma vaga de AI Engineer Júnior — toda decisão de arquitetura está documentada e pensada para ser explicada numa entrevista técnica. Documento completo: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## O que o agente faz

- **Financeiro**: registra despesas e receitas, calcula faturamento/lucro/margem, acompanha progresso de meta.
- **Comercial**: registra vendas (com baixa de estoque atômica), consulta produtos/clientes, consulta CEP e CNPJ (via um servidor MCP próprio).
- **Análise**: compara períodos, explica variação, simula cenários ("e se eu aumentar o preço em 10%?") — sem persistir nada, sempre declarando a premissa assumida.
- **Conhecimento**: responde dúvidas de MEI/DAS/gestão citando a fonte, via RAG sobre uma base própria (pgvector).
- **Roteamento visível**: cada resposta mostra qual dos quatro especialistas (Financeiro/Comercial/Analista/Geral) atendeu o turno — e por quê.

## Stack

| Camada            | Tecnologia                                                       |
| ----------------- | ---------------------------------------------------------------- |
| Frontend          | Next.js (App Router) · TypeScript · Tailwind CSS · Vercel AI SDK |
| Backend           | NestJS · TypeScript · Prisma                                     |
| Agente            | LangGraph (multiagente) · LangChain · Google Gemini              |
| Protocolo de tool | MCP (servidor Node.js standalone)                                |
| Banco             | PostgreSQL + pgvector                                            |
| Infra             | Docker · Docker Compose (dev e produção)                         |

Arquitetura completa — modelo de dados, decisões de design, armadilhas encontradas e como foram resolvidas — em [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Como rodar

### Pré-requisitos

- **Docker** e **Docker Compose v2** — é só o que você precisa para subir a aplicação.
- **Node.js 22+** — só se for rodar testes ou scripts direto no host (ver [Testes](#testes)). Para usar a aplicação, não é necessário.
- Uma **chave da API do Gemini** ([Google AI Studio](https://aistudio.google.com/apikey), tem tier gratuito) — sem ela tudo sobe e o CRUD funciona, mas o chat com o agente não responde.

### Desenvolvimento

**1. Configure o ambiente:**

```bash
cp .env.example .env
```

Abra o `.env` e preencha:

| Variável                              | O que colocar                                                                                                           |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `GEMINI_API_KEY`                      | Sua chave do Google AI Studio                                                                                           |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` | Qualquer valor (é um banco local) — ex.: `user` / `password`                                                            |
| `JWT_SECRET`                          | Qualquer string longa e aleatória                                                                                       |
| `JWT_REFRESH_SECRET`                  | Outra string longa e aleatória — **precisa ser diferente de `JWT_SECRET`**, o backend se recusa a subir se forem iguais |

> `DATABASE_URL` já vem preenchida e aponta para `db` (o hostname do Postgres dentro da rede do Docker). Se você mudar `POSTGRES_USER`/`POSTGRES_PASSWORD`, ajuste-a também.

**2. Suba tudo — este é o único comando necessário:**

```bash
docker compose up -d --build
```

O primeiro `up` demora alguns minutos (build das quatro imagens). Depois disso a ordem é automática: o Postgres sobe e fica saudável, um serviço one-shot (`db-setup`) aplica as migrations e roda o seed, e só então backend e frontend iniciam.

> **Por que `--build`?** Numa máquina limpa ele é opcional — sem imagem nenhuma, o `up` já constrói. Ele importa **depois de um `git pull`**: o Compose reaproveita a imagem existente e _não_ reconstrói sozinho quando o `Dockerfile` muda, e o container sobe com o código antigo. Usar `--build` sempre custa alguns segundos (o cache do Docker faz o resto) e elimina essa classe de problema.

**3. Abra `http://localhost:3000`.**

A página inicial explica o projeto e tem um botão **Entrar**, que leva ao login. Use o usuário criado pelo seed:

```
e-mail:  demo@empreendai.com
senha:   demo123456
```

Esse usuário já vem com produtos e uma venda de exemplo, então o agente tem dado real para responder desde a primeira pergunta — experimente `quanto vendi esse mês?`.

> Não existe tela de cadastro: a criação de conta só é exposta pela API (`POST /api/v1/auth/register`). Para a demonstração, use o usuário do seed.

**Pronto.** Frontend em `http://localhost:3000`, API em `http://localhost:3333/api/v1`. `backend` e `frontend` rodam com hot-reload (bind mount): editar o código recompila sozinho.

Para conferir que subiu tudo:

```bash
docker compose ps -a        # db, backend, mcp-server e frontend "running";
                            # db-setup "exited (0)" — ele é one-shot, terminar é o esperado
curl http://localhost:3333  # health check da API
```

**4. (Opcional) Base de conhecimento do RAG:**

O agente responde dúvidas de MEI/DAS citando a fonte — mas só depois que a base de conhecimento for indexada. Isso **não** roda automático porque consome cota de embeddings do Gemini:

```bash
cp backend/.env.example backend/.env   # ver "Rodando comandos no host", abaixo
npm ci                                 # tudo a partir da raiz do repositório
npm run ingest -w backend
```

Sem esse passo, tudo o mais funciona — só a tool `buscarConhecimento` volta vazia.

### Se algo não subir

Os sintomas abaixo aparecem quando o repositório é atualizado sobre uma stack antiga — não são erro de configuração:

| Sintoma no `docker compose logs`                             | Causa                                                                                                                                                    | Solução                                  |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `sh: nest: not found` / `sh: next: not found` (exit 127)     | Os volumes anônimos de `node_modules` sobrevivem à recriação do container e continuam sobrepondo, com o conteúdo antigo, o `node_modules` da imagem nova | `docker compose down -v` e subir de novo |
| `Cannot read package.json` / `ENOENT` em `/app/package.json` | Imagem antiga, construída antes de o Compose passar a exigir o estágio `builder`                                                                         | `docker compose up -d --build`           |

O comando abaixo resolve os dois de uma vez. **Atenção:** `-v` apaga também o volume do Postgres, ou seja, os dados de desenvolvimento — o `db-setup` recria schema e seed na subida seguinte, mas o que você tiver cadastrado à mão se perde.

```bash
docker compose down -v && docker compose up -d --build
```

### Produção (local)

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

Build multi-stage nas três imagens (sem devDependencies, sem código-fonte na imagem final), Next.js com output `standalone`, migrations aplicadas automaticamente por um serviço one-shot antes do backend subir. Diferente do compose de dev, **não roda seed** — banco de produção não se popula com dado fictício. Não inclui deploy real na nuvem nem terminação TLS — ver "Limitações e dívidas conhecidas" abaixo.

### Rodando comandos no host (testes, scripts)

Rodar qualquer coisa de dentro de `backend/` (testes e2e, `prisma migrate`, `seed`, `ingest`, `eval:routing`) exige um `.env` **próprio do backend**, separado do da raiz:

```bash
cp backend/.env.example backend/.env
```

Os dois arquivos coexistem de propósito e não são intercambiáveis: o `.env` da raiz é lido pelo Docker Compose e aponta o banco para o host `db` (que só existe dentro da rede do Docker); o `backend/.env` é lido por quem roda no host e aponta para `localhost:5432`. Ambos precisam das mesmas credenciais do Postgres.

O banco precisa estar de pé (`docker compose up -d db`).

## Testes

Requer Node 22+, `npm ci` na raiz e — para os e2e do backend — o `backend/.env` e o Postgres de pé (ver [Rodando comandos no host](#rodando-comandos-no-host-testes-scripts)).

Todos os comandos abaixo rodam **a partir da raiz** do repositório (`-w` seleciona o workspace), então dá para copiar o bloco inteiro:

```bash
npm ci                                # instala os três workspaces

npm run test     -w backend           # 350 unitários (Jest, sem rede/banco)
npm run test:e2e -w backend           #  63 e2e (Postgres real, exige backend/.env)
npm run test     -w frontend          #  75 unitários (Vitest + Testing Library)
npm run test     -w mcp-server        #  32 unitários (Jest)
```

Nenhum deles precisa de `GEMINI_API_KEY`: os testes usam um provider de LLM fake. TDD (teste antes da implementação) é a convenção do projeto — ver `CLAUDE.md`.

### Golden set de roteamento

```bash
npm run eval:routing -w backend
```

Mede a acurácia real do roteamento do agente contra o Gemini de verdade — este **precisa** de `GEMINI_API_KEY` no `backend/.env`. Fica fora do CI porque depende de chave real e o resultado flutua entre execuções. São 15 chamadas espaçadas em 15s (~4min) para respeitar o limite de 5 req/min do tier gratuito. Acurácia registrada em [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Estrutura (workspaces)

```
backend/       NestJS — API REST, grafo do agente, RAG, auth
frontend/      Next.js — chat e login
mcp-server/    Servidor MCP standalone (consulta_cep, consulta_cnpj)
docs/          ARCHITECTURE.md
```

Monorepo com npm workspaces — `npm ci` na raiz instala os três. Cada workspace tem um README próprio com os detalhes da sua camada.

## Limitações e dívidas conhecidas

- **Deploy real na nuvem** (ex.: Vercel + Railway/Render) e um `BedrockLlmProvider` alternativo ficam documentados como próximos passos em `docs/ARCHITECTURE.md`, não implementados — a interface `LLMProvider` já é o ponto de extensão para isso.
- **Sessão de refresh token é única por usuário** (sem tabela de múltiplas sessões/dispositivos) — decisão consciente de escopo.
- **`docker-compose.prod.yml` não inclui reverse proxy/TLS** — pressupõe um terminador (nginx, Caddy, ou o próprio provedor de hosting) na frente em um deploy real.
- **Cota gratuita do Gemini** — o tier free impõe **dois** limites por modelo: 5 requisições/minuto e 20/dia. Cada mensagem no chat gasta pelo menos 2 chamadas (router + especialista), então uma sessão de testes manuais esgota a cota diária rápido. É a razão de o projeto não ter uma demo pública hospedada.

## Licença

Projeto de portfólio, sem licença de uso definida.
