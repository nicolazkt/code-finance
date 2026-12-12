# Handoff do Projeto — Code Finance

Documento de continuidade técnica e de produto para qualquer agente ou pessoa desenvolvedora que assuma o repositório. Não duplica regras detalhadas já registradas nas documentações específicas e não contém credenciais nem dados financeiros reais.

## Estado atual

- **Branch principal (`main`)**: contém até a **Product Experience 2.1** (PR #9, merge `dd90c66`), em produção na Vercel (`https://code-finance-gamma.vercel.app`).
- **Entrega atual (`feat/product-experience-2-2`)**: **Product Experience 2.2** em revisão de PR, focada em composição Bento Grid, resolução contextual da estimativa patrimonial, ilha de navegação flutuante mobile sem flickers e melhorias mobile-first.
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

## Decisões importantes de arquitetura e produto

- **Sem migration destrutiva na PE 2.1**: o rollout do widget `health` usa resolução pura em `src/lib/experience.ts` com marcador interno (`-health`) apenas quando explicitamente ocultado pelo titular, mantendo compatibilidade imediata com os bancos `development` e `personal` existentes.
- **Privacidade no servidor**: valores ocultos jamais são enviados para gráficos ou para `AnimatedNumber`, e o personagem de saúde financeira recebe apenas `state="private"` sem expor pontuação ou cor subjacente.
- **Fonte única de verdade financeira**: regras puras permanecem em `src/domain/finance/` com `decimal.js`, sem duplicar cálculos no cliente.
- **Front-end orientado pela skill Apple Design**: toda alteração visual deve consultar `.agents/skills/apple-design/SKILL.md` e validar desktop, tablet, mobile, acessibilidade, `prefers-reduced-motion` e ambos os temas.

## Pendências e próximos passos

- **Próxima entrega planejada (MVP seguinte)**: Orçamentos, Metas financeiras e Relatórios com exportação CSV (permanecem fora da navegação principal até implementação).
- **Operação futura**: validação de agendamento diário de sincronização, ativação real de Google OAuth quando autorizado e consolidação histórica de patrimônio líquido conforme cobertura de passivos.

## Referências essenciais

- Orientações centrais para agentes: [AGENTS.md](../AGENTS.md)
- Arquitetura: [ARCHITECTURE.md](ARCHITECTURE.md)
- Sistema visual e movimento: [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)
- Regras financeiras: [FINANCIAL_RULES.md](FINANCIAL_RULES.md)
- Metodologia de análises e saúde: [EXPERIENCE_ANALYTICS.md](EXPERIENCE_ANALYTICS.md)
- Product Experience 2.0 e 2.1: [PRODUCT_EXPERIENCE.md](PRODUCT_EXPERIENCE.md)
- Banco de dados e sincronização: [DATABASE.md](DATABASE.md) · [SYNCHRONIZATION.md](SYNCHRONIZATION.md)
- Segurança e autenticação: [SECURITY.md](SECURITY.md) · [AUTHENTICATION.md](AUTHENTICATION.md)
- Roadmap e requisitos: [ROADMAP.md](ROADMAP.md) · [REQUIREMENTS.md](REQUIREMENTS.md)
