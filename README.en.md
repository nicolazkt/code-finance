<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/wordmark-horizontal-dark.svg" />
  <img src="public/brand/wordmark-horizontal-light.svg" alt="Code Finance" width="240" />
</picture>

<br />

**Open-source personal finance platform that brings accounts, credit cards, investments, and AI assistance together in a unified Open Finance experience.**

[![CI](https://github.com/nicolazkt/code-finance/actions/workflows/ci.yml/badge.svg)](https://github.com/nicolazkt/code-finance/actions/workflows/ci.yml)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Prisma 7](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io/)
[![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![MIT License](https://img.shields.io/badge/License-MIT-0048F5)](LICENSE)

[Versão em Português (README.md)](README.md) · [Quick Start (Demo)](#quick-start-local-demo-mode) · [Architecture](#architecture) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md)

<br />

<img src="docs/assets/hero-mobile-trio.png" alt="Code Finance — Overview, Investments 3.0, and Nance AI on mobile" width="100%" />

<sub><em>Screenshots captured from the local demo environment using 100% synthetic fictional financial data.</em></sub>

</div>

---

## Overview

**Code Finance** is a mobile-first web application and installable PWA built to bring real clarity to personal finances — uniting bank accounts, credit card bills, recurring subscriptions, monthly budgets, goals, portfolio tracking, and an opt-in AI assistant (**Nance AI**) inside one cohesive interface.

It connects to Brazilian Open Finance in read-only mode (**Meu Pluggy**) and pairs clean product design with accounting discipline: every metric separates observed facts from estimates, prevents double counting across purchases and bill payments, and enforces value privacy directly on the server.

Designed to run on lean infrastructure (PostgreSQL 17 / Neon, Next.js App Router, Vercel Hobby) with zero background polling and strict environment isolation between local demo, development, and personal self-hosted instances.

## Key Features

- **Customizable Bento Grid Overview** — estimated net wealth, Financial Health score (Nance), period cash flow, observed wealth evolution, category breakdown, budgets, goals, and recent activity, with true server-side value hiding (`valuesHidden`).
- **Idempotent Open Finance Sync (Meu Pluggy)** — paged incremental sync with `SyncCheckpoint`, `SyncRun`, PostgreSQL row leases, safe crash resumption, and optional daily scheduling (`/api/cron/daily-sync`).
- **Smart Classification & Ledger** — Brazilian merchant normalization, automatic detection of internal transfers, credit card bill payments, refunds/reversals, effective BRL conversion (`amountInAccountCurrency`), and reusable categorization rules that always respect manual edits.
- **Canonical Credit Card Bill Resolver** — accurate bill status (`open`, `closed`, `paid`, `partial`, `overdue`, `indeterminate`) decoupled from wall-clock drift, preventing double counting across card statements and checking debits.
- **Investments 3.0** — observed portfolio evolution, time-weighted Modified Dietz monthly gains/losses, chronologically validated **CDI & IPCA benchmarks (Central Bank of Brazil SGS)**, 4-tier liquidity classification, investment simulator, and opt-in retrospective CDB estimation (`?estimativa=1`) with multi-snapshot calibration strictly separated from official KPIs.
- **Subscriptions, Budgets, Goals & Reports** — separates digital subscriptions, recurring bills, and installments; integrated monthly planning; double-count-safe goals; filterable reports with CSV injection-safe exports.
- **Nance AI (Read-Only)** — contextual assistant available at `/app/nance` and as a floating panel across every authenticated route, powered by 12 server-side read-only tools and 5 deterministic financial simulators. Runs locally in **simulated mode** for the demo (zero API keys) or opt-in **GroqCloud (`openai/gpt-oss-120b`)** for personal use.
- **Privacy-First PWA & Web Push** — installable on iOS and Android, strict static-only Service Worker (`public/sw.js`, never caches private routes or payloads), `/app/notificacoes` center, and W3C VAPID P-256 Web Push with generic privacy-preserving notifications by default.
- **Three Appearance Modes** — Light, Dark, and **Pure Black (AMOLED)** with themed charts, accessible keyboard navigation, and `prefers-reduced-motion` support.

## Product Gallery

> All screenshots below were captured locally from the `demo` profile using 100% synthetic data.

### Desktop Overview & Investments 3.0

<p align="center">
  <img src="docs/assets/feature-home-desktop.png" alt="Code Finance — Desktop Bento Grid Overview" width="49%" />
  <img src="docs/assets/feature-investments-desktop.png" alt="Code Finance — Desktop Investments 3.0 with evolution and monthly gains" width="49%" />
</p>

### Financial Health, Cards, Subscriptions & Nance AI (Mobile)

<p align="center">
  <img src="docs/assets/feature-planning-nance.png" alt="Mobile deterministic Financial Health score and floating Nance AI assistant" width="49%" />
  <img src="docs/assets/feature-cards-subscriptions.png" alt="Mobile credit cards, bills, and recurring subscriptions" width="49%" />
</p>

## Engineering Highlights

1. **Decimal Accounting Precision** — all monetary columns use PostgreSQL `NUMERIC(24,8)` / `NUMERIC(36,8)` and pure domain calculations in `src/domain/finance/` run on `decimal.js`, keeping observed, estimated, and unavailable metrics cleanly separated.
2. **Server-Side Privacy Enforcement** — when `valuesHidden` is enabled, sensitive routes short-circuit on the server before querying or serializing charts, Nance buffers and redacts responses before sending them to the browser, and Web Push uses opaque tags and generic text.
3. **Strict Environment Isolation** — persisted `DatabaseProfile` checks (`DEMO`, `DEVELOPMENT`, `TEST`, `PERSONAL`) guarantee demo seeds never touch personal databases and demo credentials are rejected on any non-loopback host.
4. **Zero Idle Polling** — no `setInterval`, no background keep-alives, and on-demand external benchmark caching allow serverless databases such as Neon to auto-suspend cleanly.

## Architecture

```mermaid
flowchart LR
  UI["App Router UI\nServer Components + Client Islands\nTailwind CSS 4 · Recharts"]
  AUTH["Auth.js v5\nCredentials + scrypt\nSession Version + Rate Limit"]
  DOMAIN["Pure Financial Domain\nsrc/domain/finance/*\ndecimal.js · Modified Dietz · Bills · Health"]
  SERVER["Server Layer\nsrc/server/data/* · Server Actions\nPrivate API (/api/private/*)"]
  DB[("PostgreSQL 17\nPrisma 7 + @prisma/adapter-pg\nDatabaseProfile Isolation")]
  PLUGGY["Meu Pluggy\nRead-Only Open Finance\nIncremental Sync + Daily Cron"]
  BCB["Central Bank (SGS)\nCDI · IPCA\n24h Cache"]
  NANCE["Nance AI\n12 Read-Only Tools\ndemo-simulated | GroqCloud"]

  UI --> AUTH
  UI --> SERVER
  SERVER --> DOMAIN
  SERVER --> DB
  SERVER --> PLUGGY
  SERVER --> BCB
  SERVER --> NANCE
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/FINANCIAL_RULES.md](docs/FINANCIAL_RULES.md) for module boundaries and accounting rules (Portuguese technical documentation).

## Tech Stack

| Layer            | Technology                                 | Rationale                                                                      |
| ---------------- | ------------------------------------------ | ------------------------------------------------------------------------------ |
| Framework        | **Next.js 16 (App Router)** + React 19     | Server Components by default, clean server/client boundary, compact runtime.   |
| Language         | **TypeScript 5 (strict)**                  | End-to-end type safety across Prisma, domain rules, APIs, and UI.              |
| Styling & Charts | **Tailwind CSS 4** · **Recharts** · Lucide | Semantic tokens for Light/Dark/AMOLED and accessible responsive charts.        |
| Persistence      | **PostgreSQL 17** · **Prisma 7** (`pg`)    | Composite `userId` ownership constraints and exact `NUMERIC` storage.          |
| Financial Math   | **decimal.js**                             | Exact money, bill reconciliation, tax tiers, and Modified Dietz math.          |
| Authentication   | **Auth.js v5** + `scrypt`                  | Signed sessions, `sessionVersion` revocation, and persistent login throttling. |
| Validation & QA  | **Zod 4** · **Vitest** · **Playwright**    | Input validation, unit tests, real PostgreSQL integration tests, and E2E.      |

## Prerequisites

- **Node.js 24+** (`engines.node: 24.x`) and **npm 10+**
- **Docker** (`docker compose`) for the disposable PostgreSQL 17 demo container — or a compatible local PostgreSQL 17 instance.

## Quick Start (Local Demo Mode)

Clone and explore every Code Finance module locally in minutes — **no bank connections and no external API keys required**:

```bash
# 1. Clone and install dependencies
git clone https://github.com/nicolazkt/code-finance.git
cd code-finance
npm ci

# 2. Start the local PostgreSQL 17 demo container (port 5439)
docker compose -f docker-compose.demo.yml up -d

# 3. Bootstrap .env.local (if absent), apply migrations, and seed 13 months of fictional data
npm run demo:setup

# 4. Start the app
npm run dev
```

Visit **http://localhost:3000/login** and sign in with the local demo credentials:

- **Email:** `demo@codefinance.app`
- **Password:** `CodeFinanceDemo2026!`

> **Demo safety:** `CODEFINANCE_DB_ENV=demo` renders a discreet `Demonstração` badge in the top bar, enables local **simulated Nance AI** (zero external requests), and is **automatically blocked** on remote hosts or `PERSONAL` databases.

Reset the demo database back to its initial state at any time:

```bash
npm run demo:reset -- --confirm-demo-reset
```

## Personal Self-Hosted Setup

Personal deployments use a dedicated PostgreSQL 17 database (e.g. Neon), a gitignored `.env.personal` file, an interactively set `scrypt` password, authorized **Meu Pluggy** Open Finance connections, and optional Vercel hosting. Full instructions are in [docs/PERSONAL_SETUP.md](docs/PERSONAL_SETUP.md).

## Scripts

| Command                                       | Purpose                                                         |
| --------------------------------------------- | --------------------------------------------------------------- |
| `npm run demo:setup`                          | Prepares `demo` DB, migrations, and 13-month synthetic showcase |
| `npm run demo:reset -- --confirm-demo-reset`  | Cleanly resets the local demo database                          |
| `npm run dev` / `npm run build`               | Development server and production Next.js build                 |
| `npm run db:generate` / `npm run db:validate` | Generates Prisma 7 client and validates `prisma/schema.prisma`  |
| `npm run format:check`                        | Checks formatting with Prettier                                 |
| `npm run typecheck` / `npm run lint`          | Strict TypeScript type checking and ESLint                      |
| `npm test`                                    | Full unit test suite (Vitest)                                   |
| `npm run test:integration`                    | Real PostgreSQL integration tests (`codefinance_test`)          |
| `npm run test:e2e`                            | End-to-end & responsive verification (Playwright)               |

## Costs, Limits & Idle Behavior

Code Finance is engineered to fit personal free tiers (Vercel Hobby, Neon Free, Meu Pluggy personal use, and quota-capped GroqCloud free tier), though **actual eligibility and limits depend on each provider's current terms and quotas**:

- **Zero idle activity:** no polling loops, no persistent WebSockets, and no background keep-alives — allowing serverless PostgreSQL instances to suspend automatically.
- **Bounded automation:** optional daily sync runs at most once per day with atomic locking and hard execution deadlines; Nance AI runs strictly on explicit user requests with persistent per-minute and daily token/call budgets.

## Known Limitations

- **Google OAuth:** implemented server-side but disabled by default (`AUTH_GOOGLE_ENABLED=false`) and hidden on the login screen until explicitly enabled by the operator.
- **Open Finance historical depth:** providers typically cap historical transaction lookbacks and do not expose retroactive daily investment balances; Code Finance explicitly separates _observed_ series from opt-in _estimated_ CDB reconstructions.
- **Daily cron cadence:** free-tier Vercel Hobby schedules run daily; manual sync remains available on demand under `/app/contas`.

## Contributing & Security

- Read [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) before opening a Pull Request.
- Report security issues privately via [GitHub Security Advisories](https://github.com/nicolazkt/code-finance/security/advisories/new) — see [SECURITY.md](SECURITY.md).
- Track milestone history in [CHANGELOG.md](CHANGELOG.md).

## License & Author

Released under the **MIT License** — see [LICENSE](LICENSE).

Created by **Nicolas Lima Almeida** ([@nicolazkt](https://github.com/nicolazkt)).
