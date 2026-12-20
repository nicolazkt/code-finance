# Sistema visual

O Code Finance usa uma identidade tipográfica provisória. Geist Sans dá hierarquia às chamadas e legibilidade ao texto, com Geist Mono para informações de ambiente. O nome em texto compõe a assinatura provisória.

## Apple Design

Consulte e aplique a skill Apple Design antes de implementar, modificar ou revisar qualquer interface, inclusive navegação, dados, overlays, formulários, feedback e microinterações. Revise o resultado no navegador com a mesma referência, preservando a identidade da Code Fable, a acessibilidade e o desempenho. Use os princípios de propósito, familiaridade, flexibilidade e cuidado com o detalhe como critérios de revisão.

A skill de Emil Kowalski está em [.agents/skills/apple-design/](../.agents/skills/apple-design/), fixada no commit `1251a9da920a3bb161f5210fa812c0d5e3405712` com a licença MIT original. Para restaurar a instalação, restaure essa pasta a partir do Git do projeto. Para reinstalar diretamente da origem, rode o instalador nativo `install-skill-from-github.py --repo emilkowalski/skills --ref 1251a9da920a3bb161f5210fa812c0d5e3405712 --path skills/apple-design --dest .agents/skills` e mantenha a licença MIT do mesmo commit ao lado de `SKILL.md`. Também é possível obter os dois arquivos diretamente do commit, sem executar scripts remotos. Leia `SKILL.md` diretamente se a sessão atual não reconhecer a skill e reabra o Codex para atualizar a descoberta. Use somente dados sintéticos ao consultar ou aplicar a skill. [Origem fixada](https://github.com/emilkowalski/skills/tree/1251a9da920a3bb161f5210fa812c0d5e3405712/skills/apple-design)

## Tokens

| Token institucional | Valor     |
| ------------------- | --------- |
| Ink                 | `#050608` |
| Paper               | `#F4F4F0` |
| Code Blue           | `#0048F5` |

Os valores institucionais permanecem em `src/app/globals.css`. Prefira tokens semânticos para fundo, texto, borda, foco, ações e valores financeiros. O texto de destaque e o anel de foco ganham uma tonalidade de azul mais clara no tema escuro para preservar contraste. Use verde e vermelho com rótulos, sinais ou ícones quando houver significado financeiro.

## Componentes

- A fundação usa tokens compatíveis com shadcn/ui, `components.json` para apontar o registry à estrutura do projeto e um botão local adaptado aos controles de tema.
- O controle de tema oferece sistema, claro e escuro. O padrão acompanha o sistema e as escolhas ficam no navegador. Os botões têm nome acessível, estado pressionado e foco visível.
- A composição é mobile-first, com coluna única em telas pequenas, duas áreas de conteúdo em telas maiores e largura de leitura limitada. Priorize superfícies sólidas, espaçamento consistente e poucos agrupamentos visuais.
- Em alterações de interface, confirme legibilidade, contraste, foco, navegação por teclado e ausência de rolagem horizontal em desktop e mobile. [Temas no shadcn/ui](https://ui.shadcn.com/docs/dark-mode/next)

## Superfícies e interação

- Use `surface` para separar um conteúdo focal do fundo com profundidade discreta e contraste próprio em ambos os temas. O shell das rotas de autenticação combina uma superfície sólida com uma borda e largura limitada.
- Agrupe rótulos, campos e feedback por proximidade. Use pelo menos 44 px de área interativa, foco visível de alto contraste e texto de 16 px para preenchimento no celular. Preserve os atributos semânticos de preenchimento automático.
- Use feedback de pressão imediato e transições curtas, com o token `ease-press` para ações diretas. Respeite `prefers-reduced-motion` e preserve texto de status quando a animação estiver desligada. Use transparência apenas quando uma camada sobreposta precisar comunicar profundidade.
- Em títulos, combine tracking levemente negativo, peso e altura de linha. Em texto de apoio, use entrelinha confortável e pouco espaçamento entre letras.

## App Shell

A partir de 1024 px, a barra lateral agrupa Principal, Finanças e Preferências. O modo recolhido mantém as ações acessíveis por nome, foco e tooltip e acompanha a conta. Abaixo desse ponto, use Visão geral, Transações, Cartões, Investimentos e Mais na barra inferior. O diálogo nativo de Mais lista os destinos complementares e devolve o foco ao acionador ao fechar. A barra inferior e o diálogo respeitam as áreas seguras do dispositivo.

O painel de resumo usa a família `overview` para fundo, texto e borda sobre uma superfície escura. Use `workspace-gutter` para espaçamento fluido, `panel` para o raio de superfícies e `shadow-overlay` apenas em sobreposições. Reserve translucidez à barra móvel e use uma superfície sólida com transparência reduzida ou contraste aumentado. Ícones Lucide acompanham rótulos e o item ativo combina superfície, contraste e `aria-current`.

Em gráficos, use as cores semânticas `chart-blue`, `chart-green` e `chart-orange` com legenda textual. Recharts fornece a navegação por setas e o tooltip, e a tabela complementar expõe os mesmos dados em formato tabular. Mantenha o valor decimal original para formatação e use a conversão numérica apenas no posicionamento visual. Quando o modo de privacidade estiver ativo, retire o gráfico da árvore no servidor e mostre os marcadores formatados no lugar de valores. [Acessibilidade do Recharts](https://github.com/recharts/recharts/wiki/Recharts-and-accessibility)

Use o cabeçalho de página para título e descrição, a linha de status com texto para disponibilidade e o estado vazio para recursos planejados. Contagens, indicadores indisponíveis e funcionalidades futuras têm tratamentos distintos. Reserve o tipo monoespaçado para números pequenos, estados ou dados cuja leitura se beneficie de alinhamento.

Revise o shell em 1440 × 900, 1366 × 768, 768 × 1024, 390 × 844 e 360 × 800, em ambos os temas. Confirme teclado, foco, fechamento do diálogo, alvo de toque, contraste, ausência de cortes e estados vazios. O Playwright autenticado produz capturas com um proprietário sintético no CI. O artefato `interface-principal` contém somente as imagens dessa revisão.

## Módulos financeiros

Agrupe contas por conexão e transações por dia. O extrato usa colunas no desktop e linhas compactas no mobile, com área de toque ampla. Reserve Geist Mono ao alinhamento dos valores e combine rótulo, cor e texto para os estados. Mostre a moeda junto ao valor e use “Indisponível” para lacunas. Os formulários usam campos nativos, rótulos visíveis, feedback acessível e mudança imediata de estado ao enviar. Os detalhes reutilizam cabeçalhos, listas de dados, estados vazios e links de volta.

## Sistema de movimento e padronização (PE 2.1)

Os tokens globais de movimento ficam em `src/app/globals.css`:

- `--duration-instant` (`120ms`): feedback imediato ao pressionar (`--ease-press`).
- `--duration-fast` (`180ms`): microinterações, popovers e troca de abas internas.
- `--duration-base` (`260ms`): expansão/recolhimento da barra lateral, indicador deslizante de controles segmentados e interpolação numérica (`--ease-standard`, curva criticamente amortecida sem overshoot).
- `--duration-slow` (`340ms`): transições suaves de cor/estado e barras de progresso.

Componentes compartilhados consolidados:

- `Button` (`src/components/ui/button.tsx`): variantes semânticas `primary`, `secondary`, `outline`, `ghost` e `destructive`, área mínima de 44 px e resposta imediata ao toque.
- `Badge` e `Skeleton` (`src/components/ui/badge.tsx`, `src/components/ui/skeleton.tsx`): tons semânticos (`neutral`, `accent`, `positive`, `warning`, `negative`) e placeholders consistentes.
- `SegmentedControl` (`src/components/ui/segmented-control.tsx`): indicador ativo deslizante com preservação de rolagem (`scroll={false}`), usado em períodos, abas de Insights e filtros de histórico.
- `PeriodToolbar` (`src/components/workspace/period-toolbar.tsx`): seletor unificado de período (`Este mês`, `3 meses`, `12 meses` e popover de datas personalizadas) compartilhado entre Visão geral, Receitas e Despesas.
- `AnimatedNumber` (`src/components/ui/animated-number.tsx`): interpolação numérica interrompível em `pt-BR` com `tabular-nums`, que parte do valor anterior conhecido, nunca anima `null` como zero e nunca recebe valores quando o modo de privacidade está ativo.
- `HealthCharacter` e `HealthOverviewCard` (`src/components/workspace/health-character.tsx`, `health-overview-card.tsx`): personagem SVG minimalista sincronizado exclusivamente aos estados calculados pelo servidor, com estado neutro dedicado sob privacidade e suporte integral a `prefers-reduced-motion`.
- Barra lateral com alternador posicionado no topo junto à marca, ícones ancorados sem deslocamento horizontal e seletor rápido de tema (`Claro`, `Escuro`, `Sistema`) na barra superior sincronizado com a conta.

## Composição Bento Grid e ilha mobile (PE 2.2)

- **Bento Grid responsivo (`src/lib/bento.ts`)**: na Visão geral desktop (`xl:grid-cols-12`), Patrimônio líquido e Saúde financeira ocupam dois blocos equivalentes lado a lado com alturas harmonizadas; os demais widgets se agrupam em pares complementares e expandem automaticamente para 12 colunas quando um vizinho é ocultado ou reordenado, evitando lacunas.
- **Ilha de navegação flutuante mobile**: barra inferior redesenhada como ilha translúcida flutuante (`backdrop-filter: blur(20px) saturate(180%)` com fallback sólido em `prefers-reduced-transparency` / `prefers-contrast`), cinco áreas rigorosamente iguais (`grid-cols-5`), margem segura `env(safe-area-inset-bottom)`, indicador ativo deslizante GPU-composited (`translate3d`) com resposta otimista imediata ao toque e bottom sheet refinado para `Mais`.
- **Estabilidade de navegação**: a ilha permanece montada no `AppShell` entre trocas de rota, com prefetch seletivo nos destinos primários, esqueleto calmo em `loading.tsx` e transição sutil apenas no conteúdo.
- **Configuração contextual da estimativa patrimonial**: ação `Configurar estimativa` diretamente no card de Patrimônio líquido via `WealthEstimationDialog` quando houver sobreposição pendente entre saldos e investimentos.

## Identidade bancária, configurações agrupadas e vidro translúcido (Smart Experience 3.0)

- **Identidade visual local das instituições (`InstitutionBadge`)**: componente compartilhado (`src/components/workspace/institution-badge.tsx`) sem requisições externas que resolve monogramas e paletas locais para instituições brasileiras reconhecidas com fallback seguro de iniciais ou ícone genérico, aplicado em Visão geral, Contas, Cartões, Faturas, Investimentos e Transações.
- **Card de Patrimônio líquido e widget de Saúde financeira refinados**: o card de patrimônio aproveita o espaço interno exibindo composição por instituição (contas e investimentos separados + barra de distribuição quando matematicamente válida sem sobreposição); o widget de Saúde financeira na home foi simplificado para hierarquia limpa (personagem, pontuação/faixa, classificação honesta quanto à incerteza, 2 indicadores principais e acesso à análise completa), removendo a barra de cobertura imprecisa da home e corrigindo a barra em `/app/saude` para refletir exatamente `coverage.monetaryPercent`.
- **Configurações inspiradas em grupos iOS**: `/app/configuracoes` reorganizado em 8 grupos semânticos com ícones, `ToggleSwitch` acessíveis para booleanos, controles nativos adequados para escolhas exclusivas, organizador de widgets com arrastar e soltar + controles por teclado + prévia aproximada em Bento Grid e barra de salvamento fixa.
- **Vidro translúcido refinado no mobile**: `.workspace-topbar` e `.workspace-island` utilizam superfície translúcida (`64–68%` de opacidade) com `backdrop-filter: blur(22–26px) saturate(185–195%)`, borda sutil de destaque interno, suporte explícito a `-webkit-backdrop-filter` no Safari sem `transform` bloqueador na ilha, e fallbacks sólidos para `prefers-reduced-transparency` e `prefers-contrast`.

## Identidade do Nance, Inteligência financeira e Login (Fase 08)

- **Identidade visual e verbal do Nance (`src/components/workspace/nance.tsx`)**: Nance (derivado de _Finance_) centraliza o personagem SVG minimalista (`NanceAvatar`), seus seis estados semânticos (`private`, `learning`, `attention`, `building`, `balanced`, `solid`) e sua voz editorial — natural, amigável, concisa e profissional, sem infantilização nem gamificação excessiva. Sob privacidade ativa, o Nance assume estritamente o estado neutro (`private`) sem vazar cor, expressão ou pontuação subjacente. Essa mesma identidade servirá de base para o futuro assistente conversacional (Pós-MVP), mantendo hoje exclusivamente cálculos e insights determinísticos.
- **Navegação unificada de Inteligência financeira (`IntelligenceNav`)**: a entrada principal da barra lateral passa a se chamar `Inteligência financeira`, mantendo abas persistentes entre `Insights` (`/app/insights`) e `Saúde financeira` (`/app/saude`) e arquitetura preparada para uma futura terceira aba sem exibir recursos indisponíveis.
- **Widget equilibrado de Saúde financeira e card de Patrimônio sem overflow**: na Visão geral, a Saúde financeira exibe 4 indicadores compactos (`Poupança`, `Reserva`, `Gasto habitual`, `Comprometimento`), faixa de incerteza e cobertura discreta sem barra incorreta; o card de Patrimônio usa `min-w-0` e empilhamento adaptativo nas linhas de conta para manter `scrollWidth <= innerWidth` desde `320 px` até desktop.
- **Tela de Login redesenhada (`AuthShell`)**: composição dividida no desktop com painel institucional Code Fable e curvas geométricas abstratas (sem dados financeiros reais) ao lado de um formulário limpo e acessível; no mobile, apresentação centralizada e compacta com alternador de tema e suporte integral a autofill e `prefers-reduced-motion`.

## Always On, Assinaturas, Notificações e PWA (Fase 09)

- **Sino de notificações na barra superior (`NotificationBell`)**: ícone discreto com badge numérico compacto integrado à barra superior junto ao seletor de tema e ao botão de privacidade, mantendo ausência de rolagem horizontal em 320 px (`hidden min-[380px]:inline` no rótulo de privacidade com `aria-label` preservado).
- **Assinaturas e recorrências (`/app/assinaturas`)**: adicionada ao grupo **Planejamento** da sidebar e ao menu **Mais** no mobile (preservando 5 destinos na ilha inferior), com ícones vetoriais locais (sem chamadas externas a logotipos com dados privados), agenda de próximas cobranças, histórico expansível por cobrança e controles inline não invasivos.
- **PWA e tela offline (`/offline`, `public/icons/*`)**: ícones oficiais Code Finance (`CF` em Code Blue `#0052FF`), suporte a `display: standalone`, `apple-touch-icon`, `maskable` e tela offline segura com zero dados financeiros privados.

## Nance AI e Configurações repaginadas (Fase 10)

- **Configurações de Sincronização e Notificações (`src/app/app/configuracoes/automation-form.tsx`)**: reorganizada no mesmo padrão iOS-like de `PreferencesForm`, com resumo compacto em 4 cartões, switches em pílula (`PillSwitch`), detalhes da sincronização e `Tipos de alertas` expansíveis (`<details>`), preferências de entrega agrupadas e cartão dedicado de `Dispositivos autorizados`.
- **Nance AI (`/app/nance` e terceira aba em `IntelligenceNav`)**: chat financeiro integrado ao grupo Inteligência financeira (`Insights` · `Saúde financeira` · `Nance AI`), com rail de conversas recentes recolhível no mobile, sugestões rápidas de perguntas, streaming em tempo real com indicação das ferramentas consultadas, links rápidos para os módulos do sistema e selos de modo somente leitura e privacidade.

## Identidade visual oficial, AMOLED, Mobile 2.0 e Investimentos 2.0 (Fase 12)

- **Marca oficial (`public/brand/*`, `src/components/brand/code-finance-mark.tsx`)**: símbolo vetorial geométrico aprovado preservando o azul institucional `#0048F5` (versões cor oficial, monocromáticas clara/escura e assinatura horizontal), `src/app/icon.svg`, `public/favicon.ico` e ícones PWA (`192`, `512`, `maskable`, `apple-touch-icon`).
- **Quatro temas (`Sistema`, `Claro`, `Escuro` e `AMOLED`)**: `.amoled` utiliza fundo preto puro (`#000000`), superfícies quase pretas (`#090a0e`) e contraste WCAG AA+ integrado a `@custom-variant dark` para gráficos, menus, diálogos, ilha mobile e Nance AI.
- **Cabeçalho mobile moderno e Configurações 2.0**: no mobile (`< lg`), o cabeçalho exibe avatar de perfil com iniciais e link para `/app/configuracoes#perfil` ao lado do símbolo oficial, mantendo a ilha inferior flutuante (`grid-cols-5`); em Configurações, todos os switches ficam padronizados à direita com rótulos à esquerda e seletor visual de 4 temas.
- **Nance AI flutuante refinado**: acionador flutuante com elevação tátil, anel luminoso em `#0048F5`, pulso discreto durante processamento e abertura ancorada (`origin-bottom-right`), respeitando `prefers-reduced-motion` e consumo zero em repouso.

## Experiência Mobile-First, Nance Integrado, 3 Temas + AMOLED e Login Minimalista (Fase 13)

- **Cabeçalho mobile sem marca/logo**: no mobile autenticado, exibe apenas o avatar circular de perfil à esquerda e os controles essenciais (sino, tema, privacidade) à direita, sem `border-bottom` pesada.
- **Home mobile-first**: hero patrimonial com indicadores imediatos (`Saldo em contas`, `Total investido`, `Obrigações registradas`) logo abaixo do patrimônio líquido, composição por instituição em lista limpa (`divide-y`) sem caixas aninhadas e superfícies discretas (`border-border/68`, `rounded-[1.25rem]`).
- **Nance AI desktop & mobile**: no desktop, acionador circular compacto em repouso que expande suavemente na horizontal no hover/foco revelando `Nance AI` e animando discretamente a expressão facial (`interactive="greet"`); no mobile, botão circular acoplado diretamente à island inferior (mesma altura `4rem`, mesmo material `.workspace-island`, sem borda ou anel azul).
- **Simplificação dos temas**: somente 3 opções principais (`Sistema`, `Claro`, `Escuro`) em todos os seletores, com switch discreto `Preto puro` (identificador interno `amoled`) alinhado à direita exibido somente quando `Escuro` está selecionado.
- **Login minimalista**: composição centralizada limpa inspirada em Linear/Vercel/ChatGPT/Neon, usando o símbolo oficial `#0048F5` sem painéis promocionais, sem seletor de tema (respeitando a preferência local salva ou o tema do sistema) e sem botão desativado de Google OAuth enquanto a integração estiver desligada.

## Investimentos 3.0 e ajustes finais de interface (Fase 14)

- **Investimentos em três áreas (`Visão geral`, `Carteira`, `Análises`)**: experiência visual inspirada em íon Itaú, Itaú Investimentos e Nu Investimentos, preservando a identidade Code Finance e a integridade contábil da Fase 12.1.
- **Prioridade visual com metodologia sob demanda**: hero orientado a números (total investido, capital aplicado, rendimento e rentabilidade), gráfico interativo de evolução patrimonial (com linha opcional de capital aplicado e filtros padronizados `90d` / `12m` / `Tudo`), barras mensais de ganhos e perdas somente sobre fechamentos comparáveis com fluxos comprovados, donut interativo (`Por classe` / `Por instituição`) com logotipos bancários e painel expansível recolhido para `Metodologia e cobertura`.
- **Nomenclatura de aparência e login enxuto**: rótulo visível padronizado como `Preto puro` preservando o identificador interno `amoled` e preferências já salvas; `/login` sem seletor de tema e sem botão desativado de Google OAuth.

### Fase 15 — Padronização global, saudação personalizada e continuidade histórica

- **Tipografia e cabeçalhos unificados**: `PageHeading` (`src/components/workspace/page-parts.tsx`) alinhado à escala visual da Visão geral (`text-[1.75rem] leading-[1.08] font-semibold tracking-[-0.045em] sm:text-4xl lg:text-[2.5rem]`, subtítulo `text-xs sm:text-sm` e `mb-4 sm:mb-6`), harmonizando hierarquia e ritmo vertical em todas as páginas autenticadas.
- **`PeriodToolbar` compartilhado único**: consolida a barra de período de Visão geral, Extrato (`/app/transacoes`), Investimentos (`/app/investimentos`), Receitas, Despesas, Relatórios e Categorias em `src/components/workspace/period-toolbar.tsx`, com faixa rolável (`scrollable`) em linha única no mobile, navegação controlada via `router.push` (corrigindo o bug de desmontagem no `onSubmit` de datas personalizadas), validação `inicio <= fim` e preservação de filtros complementares (`hiddenParams`). Módulos não históricos (faturas, orçamentos mensais, saldos atuais) mantêm sua semântica própria.
- **Saudação dinâmica personalizada**: `GreetingHeading` substitui o título principal de `/app` por saudação sensível ao horário local (`Bom dia`, `Boa tarde`, `Boa noite`, `Boa madrugada`) associada a `User.displayName` (editável em `/app/configuracoes#perfil`), com fallback genérico limpo sem nomes fixos no código e mantendo `Visão geral` no menu de navegação.

### Fase 15.1 — Reconstrução histórica estimada de CDBs (opt-in separado)

- **Diferenciação visual rigorosa entre observado e estimado**: em `/app/investimentos`, o controle discreto opt-in `Histórico estimado (CDB)` (desligado por padrão) sobrepõe a série contratual em **linha tracejada âmbar (`#F59E0B`)** na _Evolução patrimonial_ e **barras tracejadas âmbar** nos meses não observados de _Ganhos e perdas por mês_, com badges (`Inclui estimativa CDB`, `Estimado · CDB % CDI`), legenda fixa, nota de calibração (erro de saldo e rendimento) e tooltips identificando explicitamente `Estimado (CDB % CDI)` vs `Observado`, mantendo os indicadores oficiais do topo 100% intocados.
