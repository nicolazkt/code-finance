# Orientações para agentes

- Siga o escopo da fase solicitada. Consulte [requisitos](docs/REQUIREMENTS.md) e [roadmap](docs/ROADMAP.md) antes de introduzir uma capacidade nova.
- Mantenha o monólito modular no App Router com TypeScript estrito. Use Server Components por padrão e isole interatividade em componentes cliente. Consulte os limites de importação em [arquitetura](docs/ARCHITECTURE.md).
- Coloque regras financeiras puras no domínio. Antes de alterar classificação, patrimônio, reconciliação ou sincronização, leia as [regras financeiras](docs/FINANCIAL_RULES.md) e cubra os casos afetados com testes.
- Use tokens semânticos do [sistema visual](docs/DESIGN_SYSTEM.md) e valide contraste, foco, responsividade e ambos os temas ao alterar a interface.
- Mantenha credenciais, dados reais e logs sensíveis fora do Git, das páginas, dos testes e das capturas. Antes de adicionar leitura ou escrita financeira, aplique autorização no servidor e isolamento de ambientes conforme [segurança](docs/SECURITY.md).
- Evite dependências sem consumidor e mantenha o lockfile atualizado junto de mudanças no manifesto. Consulte as fontes oficiais e verifique compatibilidade com Node.js 24.
- Execute `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build` e `npm run test:e2e`. A instalação inicial do browser usa `npx playwright install chromium`.
- Confira o diff e os arquivos destinados ao Git em busca de segredos e dados reais. Atualize a documentação afetada e descreva recursos planejados como futuros. Publique a aplicação ou conecte infraestrutura somente mediante autorização.
- Execute mudanças no cliente Meu Pluggy com `npm run pluggy:check -- --fixtures`. Mantenha as operações de produto somente leitura e imprima apenas contagens, tipos e estados sanitizados. Registre o nível de evidência conforme a [descoberta de dados](docs/integrations/DATA_DISCOVERY.md).
- Execute `npm run db:validate` e valide migrations com PostgreSQL 17 descartável no CI. A branch Neon development recebe somente migrations e dados sintéticos. Preserve a configuração privada em `.env.local`. [Banco de dados](docs/DATABASE.md)
- Mantenha as chamadas da Pluggy fora das transações PostgreSQL. Persista página e checkpoint juntos e valide autorização, lease e ambiente ao gravar. Consulte [sincronização](docs/SYNCHRONIZATION.md) antes de alterar o motor.
- Proteja páginas, handlers e Server Actions perto da consulta ou mutação. Resolva a identidade interna, a lista de acesso e as verificações do método autenticado no servidor. Valide o vínculo Google apenas nas sessões desse provedor. [Autenticação](docs/AUTHENTICATION.md).
- Use apenas contas e JWTs sintéticos em testes. Nunca copie credenciais ou dados do banco pessoal para desenvolvimento, demonstração ou previews.

## Front-end

Toda implementação, alteração ou revisão de front-end do Code Finance deverá utilizar a skill Apple Design de Emil Kowalski, consultar o design system do projeto e preservar a identidade visual da Code Fable. A validação deverá considerar dispositivos móveis, desktop, acessibilidade e temas claro e escuro.

Leia [.agents/skills/apple-design/SKILL.md](.agents/skills/apple-design/SKILL.md) antes de atuar em páginas, componentes, navegação, formulários, gráficos, tabelas, overlays e estados da interface. Revise a implementação com os mesmos princípios antes de concluir. O [sistema visual](docs/DESIGN_SYSTEM.md) registra origem, versão e reinstalação.

Nas rotas privadas, use a navegação compartilhada de `/app` e mantenha as consultas autorizadas por UUID no servidor. Diferencie dados indisponíveis, estados vazios e funcionalidades planejadas. Para capturas do produto, use o proprietário sintético do PostgreSQL descartável.

Nos módulos financeiros, mantenha a origem importada separada das decisões manuais e a cobertura separada dos indicadores monetários. Use decisões validadas no servidor, compare moedas explicitamente e carregue dados sintéticos do proprietário somente pelo comando administrativo de desenvolvimento.

Em Orçamentos, Metas e Relatórios, reutilize o motor canônico de fluxo (`resolveCashFlow`), trate aportes de metas estritamente como alocações de planejamento (nunca como movimentações bancárias), proteja exportações CSV contra CSV injection e respeite a ocultação de valores no servidor. Mantenha a identidade visual e verbal do **Nance** (`src/components/workspace/nance.tsx`) consistente, determinística e sem recursos conversacionais fictícios.

Na sincronização automática (`/api/cron/daily-sync`), Assinaturas (`/app/assinaturas`), PWA (`public/sw.js`) e Notificações/Web Push (`/app/notificacoes`), nunca armazene rotas ou payloads privados no cache do Service Worker, mantenha mensagens push genéricas por padrão, valide endpoints Web Push contra SSRF e exija `CRON_SECRET` + `CODEFINANCE_AUTO_SYNC_ENABLED=true` antes de executar coletas agendadas. Consulte [PWA e notificações](docs/PWA_AND_NOTIFICATIONS.md).

No **Nance AI** (`/app/nance`, `/api/private/nance/*`), mantenha o provedor desacoplado por variáveis de ambiente (`NANCE_AI_PROVIDER`, `NANCE_AI_MODEL`, `NVIDIA_API_KEY`), opere estritamente em modo **somente leitura** via ferramentas server-side isoladas por proprietário, redija valores monetários no servidor quando a privacidade estiver ativa (`valuesHidden`), aplique rate limiting persistente e nunca execute jobs ou polling contínuo. Consulte [Nance AI](docs/NANCE_AI.md).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
