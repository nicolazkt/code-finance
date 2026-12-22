# Changelog

Todas as mudanças relevantes do **Code Finance** estão documentadas neste arquivo, organizadas por marcos de entrega a partir do histórico real do repositório.

## [Unreleased] — Fase 16: Auditoria Final, Segurança, Open Source e Portfólio

### Segurança e privacidade

- Adicionados cabeçalhos HTTP defensivos globais em `next.config.ts` (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Strict-Transport-Security`) e `Cache-Control: private, no-cache, no-store` explícito em `/login`.
- Resolvido aviso transitivo de desenvolvimento (`mysql2` via Prisma CLI) com `npm audit` zerado (0 vulnerabilidades).
- Higienizada toda a documentação versionada para remover referências de infraestrutura pessoal e contagens reais.
- Criada política raiz [SECURITY.md](SECURITY.md) integrada a [docs/SECURITY.md](docs/SECURITY.md).

### Open Source, Demo Reprodutível e Interface

- Criado ambiente demonstrativo 100% local, determinístico e idempotente (`docker-compose.demo.yml`, `npm run demo:setup`, `npm run demo:reset`) com 13 meses de histórico financeiro fictício, protegido contra execução em hosts remotos ou banco pessoal.
- Adicionado selo discreto `Demonstração` exclusivo ao perfil `demo`, com explicação acessível sobre dados fictícios.
- Implementado provedor determinístico `demo-simulated` para o **Nance AI** restrito ao perfil `demo` (bloqueado em ambiente pessoal), permitindo testar o assistente com ferramentas reais sem chave de API externa.
- Corrigidos os mapeamentos de ícones institucionais (BTG Pactual, Inter, Bradesco e Caixa) em `InstitutionBadge`, removendo identificadores não verificados em favor de monogramas limpos.
- Adicionados `README.md` (PT-BR), `README.en.md` (EN), `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, templates de Issues/PR e `.env.example` completo.

---

## Fase 15.1 — Reconstrução Histórica Estimada de CDBs (`6a87a66`)

- Motor puro multi-lote `cdb-retrospective.mts` usando CDI diário oficial (BCB SGS 12, cache 24h), convenção ANBIMA, IOF/IR regressivos por lote, cobertura individual `fromIso`/`throughIso` e calibração multi-snapshot.
- Carregamento estritamente sob demanda (`?estimativa=1`), separado de KPIs oficiais e interrompido no servidor quando `valuesHidden` está ativo.

## Fase 15 — Polimento Global, Saudação Dinâmica e Reconciliação de Investimentos (`265b630`)

- Unificação global de `PageHeading` e `PeriodToolbar` compartilhado (incluindo Extrato `/app/transacoes`).
- Campo opcional `User.displayName` com saudação dinâmica conforme horário local (`GreetingHeading`) e edição em `/app/configuracoes`.
- Reconciliação histórica de investimentos por hash SHA-256, evidência de movimentações BRL e comprovação de encerramento em `observedCatalogSeries`.

## Fase 14 / 14.1 / 14.2 — Investimentos 3.0, Período Universal e Gráficos (`c16e53b`, `4616322`)

- Reformulação de `/app/investimentos` em 3 áreas (`Visão geral`, `Carteira`, `Análises`), Modified Dietz mensal ponderado no tempo, benchmarks CDI/IPCA ordenados cronologicamente e seletor universal de período no topo.
- Correção global de tooltips Recharts, cursors de toque e foco `:focus-visible` em Claro, Escuro e Preto puro.
- Rótulo `Preto puro` preservando o identificador `amoled` e simplificação da tela de `/login`.

## Fase 13 — Experiência Mobile-First e Refinamento Visual (`812f692`)

- Cabeçalho mobile nativo (avatar + controles rápidos), Home mobile compacta com instituições expansíveis, acionador do Nance integrado à island inferior (mobile) e expansivo no hover (desktop), e simplificação do seletor de temas para 3 modos + switch `Preto puro`.

## Fase 12 / 12.1 — Code Finance 2.0 (`c88f2e5`)

- Identidade visual oficial em `public/brand/*`, favicon e ícones PWA.
- Tema `Preto puro` (AMOLED), Configurações 2.0 e motor analítico de investimentos (`investments-analytics.mts`) com Modified Dietz estrito e liquidez em 4 camadas.

## Fase 11 — Precisão Cambial, Faturas Canônicas e Nance Flutuante (`a6b8389`)

- Priorização de `amountInAccountCurrency` em cobranças internacionais e diferenciação entre variação cambial e reajuste real em assinaturas.
- Resolvedor canônico de faturas (`credit-card-bills.mts`) independente da passagem do tempo.
- Assistente flutuante conversacional (`NanceFloatingAssistant`) integrado a todas as rotas autenticadas e logotipos institucionais via Pluggy CDN com fallback em monograma.

## Fase 10 / 10.1 — Nance AI e Repaginação de Configurações (`c41e2bc`, `9721602`)

- Arquitetura do assistente **Nance AI** (`/app/nance`) com 12 ferramentas somente leitura, 5 simulações determinísticas, cotas atômicas persistentes, consentimento explícito por provedor, cancelamento (`AbortSignal`) e redação integral em modo privado.
- Integração opt-in com GroqCloud (`openai/gpt-oss-120b`) com controle atômico de RPM/TPM e orçamento diário.
- Repaginação da seção de Sincronização e Notificações em Configurações.

## Fase 09 — Always On (`7b8c1ec`)

- Sincronização automática diária via Vercel Cron (`/api/cron/daily-sync`) com `CRON_SECRET`, trava atômica persistente e histórico patrimonial diário (`WealthHistorySnapshot`).
- Módulo completo de **Assinaturas e recorrências** (`/app/assinaturas`).
- PWA instalável com cache estrito de ativos estáticos (`public/sw.js`) e central de notificações + Web Push nativo (W3C VAPID).

## Fase 08 — Smart Planning & Nance (`f706276`)

- Módulos de **Orçamentos** (`/app/orcamentos`), **Metas** (`/app/metas`) e **Relatórios** (`/app/relatorios` com exportação CSV protegida contra CSV injection).
- Identidade visual e verbal do **Nance** e navegação unificada de Inteligência financeira.

## Fases 01–07 + Product Experience 2.x + Financial Intelligence 2.0 + Smart Experience 3.0

- Fundação Next.js App Router + TypeScript estrito + Prisma 7 + PostgreSQL 17.
- Conector Open Finance somente leitura (Meu Pluggy) com sincronização incremental idempotente, checkpoints e leases.
- Autenticação privada com scrypt, `sessionVersion` e rate limiting persistente.
- Bento Grid responsivo, ilha de navegação mobile, categorização automática brasileira, saúde financeira com faixa algébrica transparente e reconciliação de estornos/faturas.
