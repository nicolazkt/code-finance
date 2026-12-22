<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/wordmark-horizontal-dark.svg" />
  <img src="public/brand/wordmark-horizontal-light.svg" alt="Code Finance" width="240" />
</picture>

<br />

**Plataforma open source de gestão financeira pessoal que reúne contas, cartões, investimentos e inteligência artificial em uma experiência integrada ao Open Finance.**

[![CI](https://github.com/nicolazkt/code-finance/actions/workflows/ci.yml/badge.svg)](https://github.com/nicolazkt/code-finance/actions/workflows/ci.yml)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Prisma 7](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io/)
[![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Licença MIT](https://img.shields.io/badge/Licen%C3%A7a-MIT-0048F5)](LICENSE)

[English version (README.en.md)](README.en.md) · [Demonstração local](#instalação-rápida-modo-demonstração) · [Arquitetura](#arquitetura) · [Segurança](SECURITY.md) · [Contribuir](CONTRIBUTING.md)

<br />

<img src="docs/assets/hero-mobile-trio.png" alt="Code Finance — Visão geral, Investimentos 3.0 e Nance AI em mobile" width="100%" />

<sub><em>Capturas geradas no ambiente de demonstração local com dados financeiros 100% fictícios.</em></sub>

</div>

---

## O que é o Code Finance

O **Code Finance** é uma aplicação web mobile-first e PWA instalável criada para dar clareza real à vida financeira pessoal — reunindo saldo em contas, faturas de cartão, assinaturas recorrentes, orçamentos, metas, investimentos e um assistente de inteligência artificial (**Nance AI**) em uma única experiência coesa.

A plataforma se conecta ao Open Finance em modo somente leitura (**Meu Pluggy**) e combina design limpo com rigor contábil: cada indicador diferencia dados observados de estimativas, evita dupla contagem entre compras e pagamentos de fatura e protege a privacidade dos valores diretamente no servidor.

Projetado para rodar em infraestrutura enxuta (PostgreSQL 17 / Neon, Next.js App Router e Vercel Hobby) sem polling contínuo, mantendo isolamento rigoroso entre ambientes de demonstração, desenvolvimento e uso pessoal.

## Principais funcionalidades

- **Visão geral em Bento Grid personalizável** — patrimônio líquido estimado, saúde financeira (Nance), fluxo do período, evolução observada, distribuição de despesas, orçamentos, metas e movimentações recentes, com ocultação real de valores no servidor (`valuesHidden`).
- **Open Finance idempotente (Meu Pluggy)** — sincronização incremental por páginas com `SyncCheckpoint`, `SyncRun`, leases exclusivas no PostgreSQL, retomada segura após interrupções e agendamento diário opcional (`/api/cron/daily-sync`).
- **Classificação e extrato inteligentes** — normalização de estabelecimentos brasileiros, detecção automática de transferências internas, pagamentos de fatura, estornos/reembolsos, conversão cambial efetiva (`amountInAccountCurrency`) e regras reutilizáveis preservando decisões manuais.
- **Cartões e faturas canônicas** — estado de fatura (aberta, fechada, paga, parcial, vencida ou indeterminada) independente da passagem do tempo, com conciliação de pagamentos sem dupla contagem.
- **Investimentos 3.0** — evolução patrimonial observada, ganhos e perdas mensais com Modified Dietz ponderado no tempo, comparação cronológica com **CDI e IPCA oficiais (BCB SGS)**, liquidez em 4 camadas, simulador e reconstrução histórica estimada opt-in de CDBs (`?estimativa=1`) com calibração multi-snapshot separada dos KPIs oficiais.
- **Assinaturas, Orçamentos, Metas e Relatórios** — separação entre assinaturas digitais, contas fixas e parcelamentos; planejamento mensal integrado; metas sem dupla contagem de recursos vinculados; relatórios filtráveis com exportação CSV protegida contra CSV injection.
- **Nance AI (somente leitura)** — assistente contextual acessível em `/app/nance` e via painel flutuante em todas as rotas autenticadas, equipado com 12 ferramentas somente leitura e 5 simulações financeiras determinísticas. Funciona com provedor **local simulado** no modo demo (zero chaves de API) ou via **GroqCloud (`openai/gpt-oss-120b`)** opt-in em uso pessoal.
- **PWA segura e notificações Web Push** — instalável em iOS e Android, Service Worker restrito a ativos estáticos (nunca armazena rotas ou dados privados), central `/app/notificacoes` e Web Push nativo via VAPID P-256 com privacidade por padrão.
- **Três modos de aparência** — Claro, Escuro e **Preto puro (AMOLED)** com adaptação de gráficos, tooltips, foco por teclado e `prefers-reduced-motion`.

## Galeria do produto

> Todas as imagens abaixo foram capturadas no ambiente `demo` local com dados sintéticos fictícios.

### Visão geral e Investimentos no desktop

<p align="center">
  <img src="docs/assets/feature-home-desktop.png" alt="Code Finance — Visão geral desktop em Bento Grid" width="49%" />
  <img src="docs/assets/feature-investments-desktop.png" alt="Code Finance — Investimentos 3.0 com evolução patrimonial e ganhos mensais" width="49%" />
</p>

### Saúde Financeira, Cartões, Assinaturas e Nance AI (mobile)

<p align="center">
  <img src="docs/assets/feature-planning-nance.png" alt="Saúde financeira com nota determinística e assistente Nance flutuante no mobile" width="49%" />
  <img src="docs/assets/feature-cards-subscriptions.png" alt="Cartões, faturas e assinaturas recorrentes no mobile" width="49%" />
</p>

## Diferenciais de engenharia

1. **Rigor contábil com aritmética decimal** — todo valor financeiro usa `NUMERIC(24,8)` / `NUMERIC(36,8)` no PostgreSQL e `decimal.js` no domínio (`src/domain/finance/`), evitando erros de ponto flutuante e separando estritamente dados observados, estimados e indisponíveis.
2. **Privacidade aplicada no servidor** — quando o modo de ocultação (`valuesHidden`) está ativo, rotas críticas interrompem leituras e serializações no servidor, o Nance aplica redação integral antes de enviar qualquer texto ao navegador e o Web Push envia apenas mensagens genéricas com `tag` opaca.
3. **Isolamento físico e lógico de ambientes** — `DatabaseProfile` (`DEMO`, `DEVELOPMENT`, `TEST`, `PERSONAL`) impede que seeds de demonstração rodem no banco pessoal ou que credenciais de demonstração sejam aceitas fora de `localhost`/`127.0.0.1`.
4. **Zero polling e zero custo em repouso** — nenhum `setInterval`, keep-alive ou consulta em segundo plano. A aplicação respeita suspensão automática do PostgreSQL (Neon) e carrega séries externas sob demanda com cache.

## Arquitetura

```mermaid
flowchart LR
  UI["App Router UI\nServer Components + Client Islands\nTailwind CSS 4 · Recharts"]
  AUTH["Auth.js v5\nCredentials + scrypt\nSession Version + Rate Limit"]
  DOMAIN["Domínio Financeiro Puro\nsrc/domain/finance/*\ndecimal.js · Modified Dietz · Faturas · Saúde"]
  SERVER["Camada Servidor\nsrc/server/data/* · Server Actions\nAPI Privada (/api/private/*)"]
  DB[("PostgreSQL 17\nPrisma 7 + @prisma/adapter-pg\nDatabaseProfile Isolation")]
  PLUGGY["Meu Pluggy\nOpen Finance Read-Only\nSync Incremental + Cron Diário"]
  BCB["Banco Central (SGS)\nCDI · IPCA\nCache 24h"]
  NANCE["Nance AI\n12 Tools Read-Only\ndemo-simulated | GroqCloud"]

  UI --> AUTH
  UI --> SERVER
  SERVER --> DOMAIN
  SERVER --> DB
  SERVER --> PLUGGY
  SERVER --> BCB
  SERVER --> NANCE
```

Consulte [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) e [docs/FINANCIAL_RULES.md](docs/FINANCIAL_RULES.md) para os limites de importação e regras de negócio completas.

## Stack técnica

| Camada             | Tecnologia                                 | Por que foi escolhida                                                             |
| ------------------ | ------------------------------------------ | --------------------------------------------------------------------------------- |
| Framework          | **Next.js 16 (App Router)** + React 19     | Server Components por padrão, isolamento servidor/cliente e deploy enxuto.        |
| Linguagem          | **TypeScript 5 (estrito)**                 | Contratos fortes entre banco, domínio financeiro, APIs e interface.               |
| Estilo e gráficos  | **Tailwind CSS 4** · **Recharts** · Lucide | Tokens semânticos para Claro/Escuro/Preto puro e gráficos responsivos acessíveis. |
| Persistência       | **PostgreSQL 17** · **Prisma 7** (`pg`)    | Integridade referencial, chaves compostas por `userId` e precisão `NUMERIC`.      |
| Precisão numérica  | **decimal.js**                             | Cálculos financeiros, faturas, IOF/IR e Modified Dietz sem erro binário.          |
| Autenticação       | **Auth.js v5** + `scrypt`                  | Sessões assinadas, revogação via `sessionVersion` e limite persistente de login.  |
| Validação e testes | **Zod 4** · **Vitest** · **Playwright**    | Validação de borda, testes unitários, integração real em PostgreSQL e E2E visual. |

## Pré-requisitos

- **Node.js 24+** (`engines.node: 24.x`) e **npm 10+**
- **Docker** (Docker Desktop ou Docker Engine com `docker compose`) para subir o PostgreSQL 17 local do ambiente demonstrativo — ou um PostgreSQL 17 local compatível.

## Instalação rápida (Modo Demonstração)

Qualquer pessoa pode clonar e explorar todos os módulos do Code Finance localmente em poucos minutos, **sem conectar bancos reais e sem chaves de API**:

```bash
# 1. Clone o repositório e instale as dependências
git clone https://github.com/nicolazkt/code-finance.git
cd code-finance
npm ci

# 2. Suba o banco PostgreSQL 17 descartável de demonstração (porta 5439)
docker compose -f docker-compose.demo.yml up -d

# 3. Crie o .env.local seguro (se não existir), aplique migrations e popule 13 meses fictícios
npm run demo:setup

# 4. Inicie a aplicação
npm run dev
```

Abra **http://localhost:3000/login** e entre com a conta demonstrativa gerada pelo comando:

- **E-mail:** `demo@codefinance.app`
- **Senha:** `CodeFinanceDemo2026!`

> **Segurança do modo demo:** o perfil `CODEFINANCE_DB_ENV=demo` exibe o selo discreto `Demonstração` no cabeçalho, ativa o **Nance AI simulado localmente** (zero chamadas externas) e é **bloqueado automaticamente** em hosts remotos ou em bancos com perfil `PERSONAL`.

Para limpar e restaurar o banco demonstrativo do zero:

```bash
npm run demo:reset -- --confirm-demo-reset
```

## Configuração de instância pessoal (Self-Hosted)

O modo pessoal utiliza um banco PostgreSQL 17 dedicado (ex.: Neon), arquivo `.env.personal` fora do Git, senha definida interativamente via `scrypt`, conexões Open Finance autorizadas no **Meu Pluggy** e deploy opcional na Vercel.

Siga o passo a passo completo em [docs/PERSONAL_SETUP.md](docs/PERSONAL_SETUP.md).

Resumo das integrações opcionais:

- **Open Finance (Meu Pluggy):** somente leitura, desabilitado por padrão (`CODEFINANCE_ALLOW_REAL_SYNC=false`). Veja [docs/SYNCHRONIZATION.md](docs/SYNCHRONIZATION.md).
- **Nance AI externo:** desabilitado em produção até configuração explícita de provedor autorizado (`NANCE_AI_PROVIDER=groq`, `GROQ_API_KEY`) e consentimento do titular em `/app/nance` ou `/app/configuracoes`. Veja [docs/NANCE_AI.md](docs/NANCE_AI.md).
- **PWA e Web Push:** requer chaves VAPID P-256 geradas pelo titular (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`). Veja [docs/PWA_AND_NOTIFICATIONS.md](docs/PWA_AND_NOTIFICATIONS.md).

## Scripts principais

| Comando                                       | Finalidade                                                           |
| --------------------------------------------- | -------------------------------------------------------------------- |
| `npm run demo:setup`                          | Prepara banco `demo`, migrations e 13 meses de dados fictícios       |
| `npm run demo:reset -- --confirm-demo-reset`  | Reinicia integralmente o banco local de demonstração                 |
| `npm run dev` / `npm run build`               | Servidor de desenvolvimento e build de produção Next.js              |
| `npm run db:generate` / `npm run db:validate` | Gera cliente Prisma 7 e valida `prisma/schema.prisma`                |
| `npm run format:check`                        | Verifica formatação com Prettier                                     |
| `npm run typecheck` / `npm run lint`          | Verificação TypeScript estrita e ESLint                              |
| `npm test`                                    | Suíte completa de testes unitários (Vitest)                          |
| `npm run test:integration`                    | Testes de integração com PostgreSQL descartável (`codefinance_test`) |
| `npm run test:e2e`                            | Testes ponta a ponta e responsividade (Playwright)                   |

## Custos, limites e comportamento em repouso

O projeto foi desenhado para operar em camadas gratuitas pessoais (como Vercel Hobby, Neon Free, Meu Pluggy para uso pessoal e GroqCloud gratuito sob cotas rígidas), mas **a elegibilidade e os limites vigentes dependem sempre dos planos e termos atuais de cada provedor**:

- **Em repouso:** zero timers de polling, zero WebSockets persistentes e zero jobs contínuos — o banco PostgreSQL pode suspender automaticamente quando não há navegação ativa.
- **Sincronização automática:** no máximo 1 execução diária opcional via Vercel Cron (`/api/cron/daily-sync`), com trava atômica, orçamento máximo de tempo e desativação imediata por variável de ambiente ou interface.
- **Nance AI:** acionado exclusivamente por clique/envio do usuário, sujeito a limites atômicos persistentes por minuto e por dia.

## Limitações conhecidas

- **Google OAuth:** infraestrutura implementada no servidor, porém mantida desativada por padrão (`AUTH_GOOGLE_ENABLED=false`) e oculta na tela de login até configuração explícita pelo operador.
- **Histórico retroativo Open Finance:** APIs Open Finance costumam limitar o histórico inicial de movimentações e não fornecem saldos diários passados de investimentos. Por isso, o Code Finance diferencia claramente _histórico observado_ de _estimativa opt-in de CDBs_.
- **Frequência de sincronização gratuita:** em contas Vercel Hobby, o cron diário executa uma vez ao dia; atualizações sob demanda continuam disponíveis manualmente em `/app/contas`.

## Solução de problemas (Troubleshooting)

- **Porta 5439 ocupada ao subir o Docker:** pare outro serviço usando a porta `5439` ou ajuste `docker-compose.demo.yml` e `DATABASE_URL` no `.env.local`.
- **Erro `missing-database-profile` ou recusa de ambiente:** verifique se `CODEFINANCE_DB_ENV` corresponde ao perfil gravado no banco (`demo` para demonstração, `development` para dev, `personal` para pessoal).
- **Nance AI indisponível:** no ambiente local de demonstração, certifique-se de que `NANCE_AI_PROVIDER=demo-simulated` e `CODEFINANCE_DB_ENV=demo` estão ativos no `.env.local`.
- **Testes E2E falhando por browser ausente:** execute `npx playwright install chromium` antes de `npm run test:e2e`.

## Documentação técnica

- [Arquitetura](docs/ARCHITECTURE.md) · [Requisitos](docs/REQUIREMENTS.md) · [Roadmap](docs/ROADMAP.md)
- [Regras Financeiras](docs/FINANCIAL_RULES.md) · [Inteligência e Saúde Financeira](docs/EXPERIENCE_ANALYTICS.md)
- [Banco de Dados](docs/DATABASE.md) · [Sincronização](docs/SYNCHRONIZATION.md) · [Preparação Pessoal](docs/PERSONAL_SETUP.md)
- [Segurança](SECURITY.md) · [Segurança Arquitetural](docs/SECURITY.md) · [Autenticação](docs/AUTHENTICATION.md)
- [PWA e Notificações](docs/PWA_AND_NOTIFICATIONS.md) · [Nance AI](docs/NANCE_AI.md) · [Sistema Visual](docs/DESIGN_SYSTEM.md)
- [Changelog](CHANGELOG.md) · [Contribuindo](CONTRIBUTING.md) · [Código de Conduta](CODE_OF_CONDUCT.md)

## Licença e autoria

Distribuído sob a licença **MIT** — veja [LICENSE](LICENSE) para detalhes.

Desenvolvido por **Nicolas Lima Almeida** ([@nicolazkt](https://github.com/nicolazkt)).
