# Handoff do Projeto — Code Finance

Documento de continuidade técnica e de produto para qualquer agente ou pessoa desenvolvedora que assuma o repositório. Não duplica regras detalhadas já registradas nas documentações específicas e não contém credenciais nem dados financeiros reais.

## Estado atual

- **Branch principal (`main`)**: contém até a **Fase 09 — Always On** (PR #14, merge `7b8c1ec`), publicada em produção na Vercel (`https://code-finance-gamma.vercel.app`), com as migrations aditivas `20261213002000_phase_09_always_on` e `20261213003000_phase_09_always_on_hardening` aplicadas nos bancos `development` e `personal`, preservando integralmente dados pessoais, credenciais, classificações e preferências existentes (`1` usuário, `2` conexões, `5` contas, `450` transações, `18` investimentos, `4` regras).
- **Automações em produção**: sincronização diária habilitada (`vercel.json` `0 12 * * *` UTC ≈ **09h00–09h59 no horário de Fortaleza/Brasília, UTC-3**), `CRON_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT` configurados exclusivamente em Vercel Production, `CODEFINANCE_AUTO_SYNC_ENABLED=true` e `AutomationPreference.autoSyncEnabled=true`. Notificações Web Push permanecem opt-in (`pushEnabled=false`, `0` dispositivos) aguardando ativação explícita no celular do titular.
- **Infraestrutura ativa**: Next.js 16 (App Router), TypeScript estrito, Tailwind CSS 4, Recharts, Prisma 7, PostgreSQL Neon (branches separadas `development` e instância pessoal dedicada), Auth.js (Credentials nativo; Google OAuth implementado e desativado por padrão) e Vercel.

## Funcionalidades concluídas

- Fundação do monólito modular, tokens Code Fable (`Ink`, `Paper`, `Code Blue`) e temas claro/escuro/sistema.
- Conector de leitura Meu Pluggy com diagnóstico local, fixtures sintéticas e sincronização idempotente com checkpoints e leases.
- Autenticação nativa por e-mail e senha com revogação por versão de sessão e limite persistente de tentativas.
- Módulos financeiros autenticados: Visão geral, Contas, Transações (extrato, revisão manual, vínculos de transferência/estorno, revisão em lote), Categorias e regras, Cartões e faturas, Investimentos, Receitas, Despesas, Insights, Saúde financeira e Configurações.
- **Product Experience 2.1**:
  - Widget independente de Saúde financeira em destaque na Visão geral com rollout não destrutivo para usuários existentes.
  - Personagem SVG minimalista animado refletindo exclusivamente estados calculados pelo servidor, com estado neutro sob privacidade.
  - Barra lateral com controle no topo junto à marca, ícones ancorados sem salto horizontal e transições interrompíveis.
  - Seletor rápido de tema (`Claro`, `Escuro`, `Sistema`) na barra superior sincronizado com a conta.
  - Padronização global de `Button`, `Badge`, `Skeleton`, `SegmentedControl`, `PeriodToolbar` e `AnimatedNumber` (formatação `pt-BR`, `tabular-nums`, interrompível e seguro sob privacidade).
- **Product Experience 2.2**:
  - Dashboard em Bento Grid responsivo (`src/lib/bento.ts`) com Patrimônio líquido e Saúde financeira lado a lado no desktop e recomposição sem buracos ao ocultar ou reordenar widgets.
  - Resolução contextual da estimativa patrimonial (`WealthEstimationDialog`) diretamente no card de Patrimônio líquido, expondo saldos e investimentos separadamente e permitindo confirmar exclusão, inclusão total ou inclusão parcial sem dupla contagem.
  - Ilha de navegação flutuante mobile translúcida (`grid-cols-5`, `safe-area-inset-bottom`, indicador deslizante otimista, bottom sheet `Mais` refinado) persistente entre rotas e sem flickers.
  - Correção de renderização do personagem SVG no WebKit (`useId` + animação GPU) e evolução da análise parcial de Saúde financeira com contagem de indicadores disponíveis e ações diretas para cada pendência.
  - Melhorias de composição em Investimentos, Saúde financeira e loading state em Bento.
- **Financial Intelligence 2.0** (incorporada à `main` pelo PR #11, em produção na Vercel e reprocessada no banco pessoal):
  - Categorização automática ampliada com reconhecimento robusto de estabelecimentos brasileiros (99, Uber, iFood, supermercados, farmácias, postos, assinaturas), normalização de prefixos bancários, estornos/reembolsos explícitos (`REEMBOLSO 99`, `ESTORNO UBER`, `DEVOLUÇÃO IFOOD`, descontos em fatura), vinculação automática idempotente de estornos (`findAutomaticRefundMatch` integrada a `storeTransactions` e `reclassifyHistoryPage`), aplicações financeiras e tratamento pragmático de PIX a terceiros (`Pagamentos a terceiros` / `Outros gastos`) preservando entradas/saídas ambíguas em grupos separados.
  - Quatro níveis claros de evidência (`Confirmada`, `Automática`, `Provisória`, `Precisa de atenção`) e fluxo natural de edição em 3 perguntas (tipo, categoria compatível e "lembrar para semelhantes" com contagem prévia de impacto e proteção contra regras amplas), preservando de forma independente as origens manuais de categoria e classificação, além de edição rápida no extrato (bottom sheet mobile / drawer desktop) e detalhes técnicos em seção avançada recolhível.
  - Saúde financeira baseada em cobertura estritamente econômica (excluindo transferências/aplicações) e materialidade (`Dados insuficientes`, `Avaliação estimada` sobre componentes conhecidos com faixa algébrica `min`–`max` transparente incorporando gastos provisórios e valores a esclarecer, e `Avaliação consolidada`).
  - Estimativa automática de despesas em 3–6 meses (média vs mediana) diferenciando **liquidez imediata** (contas) de **investimentos potencialmente resgatáveis** (posição recente sem vencimento futuro) e **investimentos com vencimento futuro**, e previsão automática de obrigações para 30 dias sem presumir ausência de registros como zero nem confundir saldo total de empréstimo com parcela mensal.
  - Script de simulação/reprocessamento idempotente `npm run intelligence:simulate` (somente leitura por padrão, saída estritamente sanitizada) e suíte sintética cobrindo todos os cenários financeiros. No banco pessoal (450 movimentações), a classificação evoluiu de 64% para 92%, 4 estornos inequívocos foram vinculados automaticamente e a Saúde financeira passou a exibir avaliação estimada com 6/6 indicadores calculados.

- **Smart Experience 3.0** (incorporada à `main` pelo PR #12, em produção na Vercel, migration aditiva `20261212001000_smart_experience_3` aplicada e reprocessamento idempotente concluído no banco pessoal):
  - Reconhecimento estrutural de variações de pagamento de fatura (incluindo literal `Pagamento de fatura`), com proteções negativas contra falsos positivos em faturas de concessionárias, pagamentos antecipados genéricos, recebimentos bancários genéricos e estornos que mencionam fatura. No banco pessoal (450 movimentações), `UNCLASSIFIED` caiu de 35 para 17 (−51%), `BILL_PAYMENT` subiu de 20 para 38, a classificação global subiu de 92% para 96%, a cobertura monetária econômica na janela fechada subiu de 74% para 89%, as saídas a esclarecer caíram para 0 e a reexecução confirmou idempotência absoluta (`0/0/0`), preservando integralmente decisões manuais, regras e vínculos.
  - Paridade exata entre contagens de pendências da Saúde financeira e `/app/transacoes` via mesma janela histórica (`from`/`to`), `resolveCashFlow` e filtros contextuais (`attention=health`, `health-all`, `unlinked-refunds`, `provisional`).
  - Janela coerente única (6m ou 3m) para renda/despesas/saúde, auditoria de cobertura de cartão alinhada por ciclo sem afirmar despesa adicional comprovada, unificação da substituição manual opcional de obrigações entre Saúde, Compromissos e Previsão, separação entre previsão de desembolsos e previsão de consumo (com parcelas futuras conhecidas, sem duplicar faturas e compras no cartão), referência retrospectiva identificada como modelo simplificado e reserva com guarda de 30% sobre despesas essenciais + tratamento estrito de `amountWithdrawal = 0` + confirmação opcional de liquidez por investimento (`Investment.liquidityCondition`).
  - Widget minimalista de Saúde financeira na home (2 indicadores principais, alerta de incerteza de faixa e barra de cobertura corrigida em `/app/saude`), página `/app/saude` redesenhada em 5 seções naturais com metodologia recolhível e card de Patrimônio líquido enriquecido com composição por instituição.
  - Componente local `InstitutionBadge` sem chamadas externas, renomeação amigável de cartões e contas (`Account.displayName`) preservando o nome original nas sincronizações, modal `Conectar instituição` em `/app/contas`, Configurações redesenhadas em 8 grupos estilo iOS com prévia visual do Bento Grid e efeito de vidro translúcido refinado no mobile (Chromium e Safari/WebKit).
- **Fase 08 — Smart Planning & Nance** (incorporada à `main` pelo PR #13, merge `f706276`, em produção na Vercel e migration aditiva `20261213001000_phase_08_smart_planning` aplicada nos bancos `development` e `personal`):
  - Correção do overflow horizontal mobile do card de Patrimônio líquido e da barra superior em 320 px validada em 320, 360, 390 e 430 px (Chromium e WebKit, claro e escuro), com verificação automatizada de visibilidade integral (bounding-box e `scrollWidth <= clientWidth`) de todos os valores monetários sem cortes por `overflow-hidden`.
  - Equilíbrio do widget de Saúde financeira na home com 4 indicadores compactos (Poupança, Reserva, Gasto habitual, Comprometimento), cobertura discreta, faixa de incerteza e identidade do **Nance** (`src/components/workspace/nance.tsx`).
  - Navegação unificada de **Inteligência financeira** com abas persistentes entre `Insights` (`/app/insights`) e `Saúde financeira` (`/app/saude`), arquitetura preparada para futura aba conversacional sem expor opções indisponíveis.
  - Redesenho da tela `/login` (composição dividida no desktop com elementos geométricos abstratos sem dados reais; centralizada no mobile), preservando 100% do Auth.js, rate limiting, revogação e Google OAuth desativado por padrão.
  - Módulos completos de **Orçamentos inteligentes** (`/app/orcamentos`, com sugestões não vinculantes baseadas exclusivamente em meses fechados com cobertura efetiva, ritmo esperado, projeção, histórico/reutilização e planejamento mensal integrado separando compatibilidade do plano, projeção realista e desembolso de 30 dias), **Metas financeiras** (`/app/metas`, separando recursos vinculados de aportes independentes sem dupla contagem, deduplicando sobreposições do mesmo recurso e entre saldo bancário que inclui investimentos, tratando projeções > 600 meses sem datas artificiais, metas vencidas, aportes futuros e capacidade compartilhada de poupança) e **Relatórios** (`/app/relatorios` + `/api/private/reports/csv` com escopo explícito por seção e nas colunas CSV, patrimônio observado filtrado por instituição, proteção contra CSV injection e confirmação explícita de privacidade no servidor), além de insights determinísticos de planejamento no Nance e widgets opcionais `budgets`/`goals` no Bento Grid.

- **Fase 09 — Always On** (incorporada à `main` pelo PR #14, merge `7b8c1ec`, em produção na Vercel com migrations aditivas `20261213002000_phase_09_always_on` e `20261213003000_phase_09_always_on_hardening` aplicadas em `development` e `personal`):
  - Sincronização automática diária (`/api/cron/daily-sync` + `vercel.json` `0 12 * * *` UTC ≈ 09h00–09h59 Fortaleza/Brasília), autenticada por `CRON_SECRET` em tempo constante, com trava atômica persistente por proprietário (`autoSyncLockId`/`autoSyncLockExpiresAt`), orçamento global de 240 s em todas as etapas, rotação justa round-robin de conexões (`autoSyncCursorConnectionId`) e reutilização das leases/checkpoints de `synchronizeConnection`.
  - Histórico patrimonial diário idempotente (`WealthHistorySnapshot`) exigindo atualização real da fonte nas últimas 48h mais recente que o snapshot anterior, reutilizando `estimateNetWealth.assetsTotal` (sem dupla contagem com `INCLUDES`) e exigindo cobertura/passivos completos antes de consolidar `estimatedNetWealth`.
  - Módulo **Assinaturas e recorrências** (`/app/assinaturas`) integrado às previsões de obrigações, desembolso/consumo de 30 dias, saúde financeira e planejamento mensal: separação de assinaturas concorrentes em cartões diferentes, preservação de `SubscriptionOverride` em mudanças de preço/agrupamento, semanal legítima sem falso positivo de duplicidade, cobertura real por checkpoint, sem inferir periodicidade anual apenas por valor alto e sem falsos positivos semestrais de 2 ocorrências.
  - **PWA instalável segura** (`src/app/manifest.ts`, ícones `public/icons/*`, `public/sw.js` `codefinance-static-v2` com limpeza restrita ao prefixo `codefinance-`, validação de URLs por origem/pathname efetivo, cabeçalhos `private, no-cache, no-store` em `/app/*` e `/api/private/*`, `/offline` sem dados privados e revogação push no logout).
  - **Central de notificações (`/app/notificacoes` + sino) e Web Push nativo (VAPID P-256)**: padronização exclusiva de servidor (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`), validação criptográfica P-256 ECDH e chaves RFC 8291 (`p256dh`/`auth`), criação idempotente e reivindicação atômica com recuperação pós-horário silencioso/backoff, tag opaca sem vazamento de dados, alertas inteligentes sem flood inicial nem faturas já pagas, e `/api/private/push/test` com rate limit e direcionamento por dispositivo.

## Decisões importantes de arquitetura e produto

- **Sem migration destrutiva na PE 2.1**: o rollout do widget `health` usa resolução pura em `src/lib/experience.ts` com marcador interno (`-health`) apenas quando explicitamente ocultado pelo titular, mantendo compatibilidade imediata com os bancos `development` e `personal` existentes.
- **Privacidade no servidor**: valores ocultos jamais são enviados para gráficos ou para `AnimatedNumber`, e o personagem de saúde financeira recebe apenas `state="private"` sem expor pontuação ou cor subjacente.
- **Fonte única de verdade financeira**: regras puras permanecem em `src/domain/finance/` com `decimal.js`, sem duplicar cálculos no cliente.
- **Front-end orientado pela skill Apple Design**: toda alteração visual deve consultar `.agents/skills/apple-design/SKILL.md` e validar desktop, tablet, mobile, acessibilidade, `prefers-reduced-motion` e ambos os temas.

## Pendências e próximos passos

- **Validação física pelo titular**: instalar a PWA na Tela de Início do celular (Safari no iPhone ou Chrome no Android), ativar **Ativar push neste dispositivo** em Configurações e acionar **Testar neste dispositivo** para confirmar o recebimento real de Web Push no aparelho.
- **Operação futura**: ativação real de Google OAuth quando autorizado e evolução conversacional do **Nance** com IA (Pós-MVP).

## Referências essenciais

- Orientações centrais para agentes: [AGENTS.md](../AGENTS.md)
- Arquitetura: [ARCHITECTURE.md](ARCHITECTURE.md)
- Sistema visual e movimento: [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)
- Regras financeiras: [FINANCIAL_RULES.md](FINANCIAL_RULES.md)
- Metodologia de análises e saúde: [EXPERIENCE_ANALYTICS.md](EXPERIENCE_ANALYTICS.md)
- Product Experience 2.0 e 2.1: [PRODUCT_EXPERIENCE.md](PRODUCT_EXPERIENCE.md)
- Banco de dados e sincronização: [DATABASE.md](DATABASE.md) · [SYNCHRONIZATION.md](SYNCHRONIZATION.md)
- Segurança e autenticação: [SECURITY.md](SECURITY.md) · [AUTHENTICATION.md](AUTHENTICATION.md)
- PWA e notificações: [PWA_AND_NOTIFICATIONS.md](PWA_AND_NOTIFICATIONS.md)
- Roadmap e requisitos: [ROADMAP.md](ROADMAP.md) · [REQUIREMENTS.md](REQUIREMENTS.md)
