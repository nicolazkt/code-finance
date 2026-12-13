# Motor de sincronização

O serviço opera por usuário e conexão. Os comandos de fixtures usam dados sintéticos e a importação real continua bloqueada por padrão.

## Fluxo

1. Confirme o perfil do banco, o ambiente da fonte e a propriedade da conexão. Adquira a lease exclusiva da conexão no PostgreSQL.
2. Consulte o item e registre consentimento, status e atualização informada pela instituição. Pule a coleta de produtos se o consentimento estiver expirado ou houver erro de login.
3. Consulte contas, cartões, faturas e posições por páginas. O catálogo só conclui após a última página. Contas e posições do catálogo completo habilitam a coleta das movimentações correspondentes.
4. Sincronize transações bancárias, de cartão e de investimentos em páginas. Para catálogos e movimentos, cada página é normalizada e persistida na mesma transação PostgreSQL que grava o próximo cursor. As chamadas externas ocorrem antes dessa transação.
5. Registre execução, erros sanitizados e snapshots. Ausência de registros na origem ou falha parcial preserva registros existentes.

## Primeira carga, incrementos e retomada

- A primeira carga usa 90 dias por padrão. Cargas seguintes repetem até 7 dias de sobreposição para capturar mudanças recentes. Os comandos aceitam `CODEFINANCE_HISTORY_DAYS`, `CODEFINANCE_OVERLAP_DAYS` e `CODEFINANCE_SYNC_THROUGH`.
- O checkpoint guarda os limites exatos da janela e o cursor opaco da próxima página. A data de conclusão só avança após a última página valer junto aos dados persistidos. Uma falha preserva o último checkpoint gravado. Na retomada, o motor continua do cursor e reaplica apenas o necessário.
- Cursor inválido reinicia o catálogo ou a janela afetada na execução seguinte. As chaves únicas tornam a releitura idempotente. Uma nova geração de catálogo distingue as contas ou posições encontradas na releitura dos registros anteriores, que permanecem no banco. A repetição de cursores é detectada também após retomadas.
- Durante retomadas, catálogos concluídos na mesma carga são reaproveitados e as tarefas menos recentemente tentadas recebem prioridade. Isso permite que faturas, transações e movimentos de investimentos avancem entre interrupções de um recurso lento. O consentimento é consultado em cada execução.
- Upserts usam as identidades externas nos seus escopos. Campos vindos da origem podem ser atualizados. Categoria efetiva, origem manual e classificação já revisada são preservadas. Faturas e referências externas são reconciliadas dentro da mesma conta quando as duas partes chegam.
- Snapshots registram o dia civil da observação em São Paulo, com chave única por posição ou conta. Repetir o mesmo dia atualiza a amostra. A última página de contas ou investimentos grava, na transação do checkpoint, a composição do catálogo para o histórico do dashboard. O subtotal exige que cada entidade comparável tenha valor observado naquele dia e naquela geração de catálogo. Uma retomada em outro dia mantém as amostras individuais, mas pode deixar o subtotal indisponível.

### Regras de categoria

Cada página consulta as regras ativas do proprietário e aplica a categoria às movimentações importadas ou sincronizadas novamente. A regra combina todos os critérios preenchidos por igualdade após normalizar espaços, acentos e maiúsculas. Empates entre categorias distintas na maior prioridade deixam o lançamento sem categoria por regra. Uma escolha manual, inclusive sem categoria, prevalece. O proprietário pode aplicar as regras a um lançamento já importado na revisão individual. Alterar uma regra só reavalia os lançamentos quando forem sincronizados novamente ou revisados com a opção de usar regras.

## Concorrência, limites e disponibilidade

Um único processo adquire a conexão por um `UPDATE` condicional. A lease tem duração de cinco minutos. Antes de gravar, a transação verifica e renova o token usando o relógio do PostgreSQL. Um processo antigo que perdeu a lease deixa de poder persistir. Uma nova execução pode reclamar a conexão após a expiração e marcar a execução anterior como falha. Conexões distintas podem avançar independentemente.

Os limites padrão da CLI por conexão são 100 consultas lógicas, 100 páginas por catálogo em cada execução e 55 segundos para chamadas externas, com controle por `CODEFINANCE_SYNC_MAX_CALLS`, `CODEFINANCE_SYNC_MAX_CATALOG_PAGES` e `CODEFINANCE_SYNC_BUDGET_MS`. As requisições externas e suas retentativas recebem cancelamento ao atingir o prazo. Uma consulta lógica pode incluir autenticação e retentativas. A gravação da página e o encerramento no PostgreSQL têm orçamentos próprios. Catálogos e movimentos interrompidos retomam a próxima página confirmada pelo checkpoint.

O status do item e a defasagem da instituição são distintos da última importação do Code Finance. Execuções podem ficar em andamento, concluir, terminar parcialmente ou falhar. Consentimento expirado, falha de autenticação, rede e indisponibilidade ficam identificáveis. A coleta consulta o que está disponível na Pluggy e preserva nulos e registros anteriores. Mensagens de erro, identificadores, quantias e payloads não são expostos no log. [Exploração da Pluggy](integrations/DATA_DISCOVERY.md)

## Sincronização manual na página Contas

A página de Contas oferece sincronização por conexão e para todas as conexões autorizadas. A sessão resolve o UUID do proprietário e o servidor verifica o ambiente, o perfil PostgreSQL, o cadastro da conexão e a lista privada de itens a cada ação antes de contatar o provedor. A ação depende de `CODEFINANCE_ALLOW_REAL_SYNC=true` em ambiente pessoal.

O lote envia uma Server Action por vez, com orçamento externo de 45 segundos por conexão e limite de função configurado para 120 segundos no Fluid Compute. Cada transação PostgreSQL tem até 20 segundos. A página mostra quantas conexões foram processadas e relata o resultado de cada uma. A opção de retomar o lote tenta as conexões ainda pendentes enquanto a página estiver aberta. Ao sair da página, a ação já enviada pode terminar e as próximas deixam de ser enviadas. Se a sessão do navegador for interrompida, a página consultará os estados persistidos na próxima visita e cada conexão poderá ser retomada a partir de seu checkpoint. O tempo total das ações e a retomada após interrupção ainda precisam ser medidos na hospedagem autorizada. [Duração de Vercel Functions](https://vercel.com/docs/functions/configuring-functions/duration)

`npm run sync:real -- --env-file .env.personal` exige perfil pessoal isolado, `CODEFINANCE_ALLOW_REAL_SYNC=true`, proprietário provisionado com senha e itens aprovados no cadastro e no arquivo selecionado. A CLI é indicada para a primeira carga, com janela inicial configurável. [Preparação da instância pessoal](PERSONAL_SETUP.md)

## Agendamento diário (Vercel Hobby — Fase 09)

O Meu Pluggy atualiza as conexões próprias a cada 24 horas e a API reflete essa coleta sem disparar nova captura bancária sob demanda. O Code Finance agenda uma execução diária incremental em `vercel.json` (`0 12 * * *` UTC ≈ **09h00–09h59 no horário de Fortaleza/Brasília, UTC-3**, fora do horário silencioso padrão 22h–08h) apontando para `/api/cron/daily-sync` (`maxDuration = 300`, Fluid Compute no plano Hobby).

- **Segurança e ativação explícita**: exige `Authorization: Bearer <CRON_SECRET>` validado em tempo constante (`crypto.timingSafeEqual`, mínimo 16 caracteres), perfil `PERSONAL`, `CODEFINANCE_ALLOW_REAL_SYNC=true`, `CODEFINANCE_AUTO_SYNC_ENABLED=true` e a preferência `AutomationPreference.autoSyncEnabled = true` do titular. Sem essas condições, retorna `401` ou `disabled` sem tocar no provedor.
- **Trava atômica persistente e concorrência**: adquire uma trava atômica por proprietário em `AutomationPreference` (`autoSyncLockId`, `autoSyncLockExpiresAt` com expiração de 5 minutos e liberação segura no `finally`), impedindo que duas invocações simultâneas executem em paralelo análises, snapshots e notificações. Mantém individualmente as leases exclusivas e checkpoints de `synchronizeConnection`, preservando compatibilidade com sincronizações manuais. Redeliveries duplicados dentro de 12 horas sem pendência `PARTIAL`/`FAILED` são ignorados (`skipped-duplicate`).
- **Orçamento global e justiça entre conexões**: aplica um orçamento global único de 240 segundos (margem de 60 segundos dentro de `maxDuration = 300`), reservando 55 segundos para snapshot patrimonial, avaliação de eventos e entrega/recuperação de Web Push (com persistência antes do encerramento). As conexões são rotacionadas em round-robin (`autoSyncCursorConnectionId`) para que conexões posteriores nunca fiquem indefinidamente sem atualização.
- **Snapshot patrimonial confiável**: grava no máximo 1 observação/dia (`WealthHistorySnapshot`) exigindo atualização real da fonte nas últimas 48h mais recente que o snapshot anterior, checkpoints de contas/investimentos completos, `assetsTotal` canônico sem dupla contagem para `balanceInvestmentTreatment = INCLUDES` e `estimatedNetWealth` somente quando os passivos e a cobertura estiverem completos.
- **Consumo estimado no plano gratuito**:
  - **Vercel Hobby (Fluid Compute)**: 1 invocação agendada/dia (~30/mês), duração típica de 15–45 s (pior caso limitado a 240 s), ~1–3 s de CPU ativa/dia e ~256–400 MB de memória por execução — fração reduzida das franquias gratuitas.
  - **Neon PostgreSQL (Free)**: ~25–50 consultas SQL enxutas por execução diária (~2–4 s de compute ativo/dia, ~0,03 compute-hours/mês), com crescimento ~365 linhas/ano em `WealthHistorySnapshot`.
  - **Meu Pluggy**: ~8–25 chamadas incrementais/dia (janela de sobreposição de 7 dias), respeitando limites de chamadas, páginas e backoff.
  - **Web Push (W3C VAPID)**: comunicação direta HTTPS (timeout 10 s, máximo 3 pushes individuais ou 1 resumo/dia), zero custo adicional.
  - Referências: [Meu Pluggy](https://docs.pluggy.ai/pt/docs/guides/meu-pluggy-personal-use) · [Limites de Cron Jobs](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)
