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
- Snapshots registram o dia UTC da observação com chave única por posição ou conta. Repetir o mesmo dia atualiza a amostra. Corridas de sincronização mantêm históricos de execução distintos.

## Concorrência, limites e disponibilidade

Um único processo adquire a conexão por um `UPDATE` condicional. A lease tem duração de cinco minutos. Antes de gravar, a transação verifica e renova o token usando o relógio do PostgreSQL. Um processo antigo que perdeu a lease deixa de poder persistir. Uma nova execução pode reclamar a conexão após a expiração e marcar a execução anterior como falha. Conexões distintas podem avançar independentemente.

Os limites padrão da CLI por conexão são 100 consultas lógicas, 100 páginas por catálogo em cada execução e 55 segundos para chamadas externas, com controle por `CODEFINANCE_SYNC_MAX_CALLS`, `CODEFINANCE_SYNC_MAX_CATALOG_PAGES` e `CODEFINANCE_SYNC_BUDGET_MS`. As requisições externas e suas retentativas recebem cancelamento ao atingir o prazo. Uma consulta lógica pode incluir autenticação e retentativas. A gravação da página e o encerramento no PostgreSQL têm orçamentos próprios. Catálogos e movimentos interrompidos retomam a próxima página confirmada pelo checkpoint.

O status do item e a defasagem da instituição são distintos da última importação do Code Finance. Execuções podem ficar em andamento, concluir, terminar parcialmente ou falhar. Consentimento expirado, falha de autenticação, rede e indisponibilidade ficam identificáveis. A coleta consulta o que está disponível na Pluggy e preserva nulos e registros anteriores. Mensagens de erro, identificadores, quantias e payloads não são expostos no log. [Exploração da Pluggy](integrations/DATA_DISCOVERY.md)

## Execução real futura

A página de Contas oferece uma Server Action por conexão. A sessão resolve o UUID do proprietário e o servidor verifica o ambiente, o perfil PostgreSQL, o cadastro da conexão e a lista privada de itens antes de contatar o provedor. A ação depende de `CODEFINANCE_ALLOW_REAL_SYNC=true` em ambiente pessoal. Seu orçamento externo é de 45 segundos em uma função com limite de 120 segundos no Fluid Compute, com até 20 segundos por transação PostgreSQL. O tempo de finalização e a retomada devem ser medidos na hospedagem autorizada.

`npm run sync:real -- --env-file .env.personal` exige perfil pessoal isolado, `CODEFINANCE_ALLOW_REAL_SYNC=true`, proprietário provisionado com senha e itens aprovados no cadastro e no arquivo selecionado. A CLI é indicada para a primeira carga, com janela inicial configurável. [Preparação da instância pessoal](PERSONAL_SETUP.md)
