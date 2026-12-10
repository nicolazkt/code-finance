# Motor de sincronização

O serviço opera por usuário e conexão. Os comandos de fixtures usam dados sintéticos e a importação real continua bloqueada por padrão.

## Fluxo

1. Confirme o perfil do banco, o ambiente da fonte e a propriedade da conexão. Adquira a lease exclusiva da conexão no PostgreSQL.
2. Consulte o item e registre consentimento, status e atualização informada pela instituição. Pule a coleta de produtos se o consentimento estiver expirado ou houver erro de login.
3. Consulte contas, cartões, faturas e posições por todas as páginas dentro do orçamento. Um catálogo com limite atingido não vira atualização concluída.
4. Sincronize transações bancárias, de cartão e de investimentos em páginas. Cada página é normalizada e persistida na mesma transação PostgreSQL que grava o próximo cursor. As chamadas externas ocorrem antes dessa transação.
5. Registre execução, erros sanitizados e snapshots. Ausência de registros na origem ou falha parcial preserva registros existentes.

## Primeira carga, incrementos e retomada

- A primeira carga usa 90 dias por padrão. Cargas seguintes repetem até 7 dias de sobreposição para capturar mudanças recentes. Os comandos aceitam `CODEFINANCE_HISTORY_DAYS`, `CODEFINANCE_OVERLAP_DAYS` e `CODEFINANCE_SYNC_THROUGH`.
- O checkpoint guarda os limites exatos da janela e o cursor opaco da próxima página. A data de conclusão só avança após a última página valer junto aos dados persistidos. Uma falha preserva o último checkpoint gravado. Na retomada, o motor continua do cursor e reaplica apenas o necessário.
- Cursor inválido em janela aberta faz a janela recomeçar na execução seguinte. As chaves únicas tornam essa releitura idempotente. A repetição de cursores é detectada também após retomadas. Não altere Item IDs em massa ou tente reconciliá-los automaticamente.
- Upserts usam as identidades externas nos seus escopos. Campos vindos da origem podem ser atualizados. Categoria efetiva, origem manual e classificação já revisada são preservadas. Faturas e referências externas são reconciliadas dentro da mesma conta quando as duas partes chegam.
- Snapshots registram o dia UTC da observação com chave única por posição ou conta. Repetir o mesmo dia atualiza a amostra. Corridas de sincronização mantêm históricos de execução distintos.

## Concorrência, limites e disponibilidade

Um único processo adquire a conexão por um `UPDATE` condicional. A lease tem duração de cinco minutos. Antes de gravar, a transação verifica e renova o token usando o relógio do PostgreSQL. Um processo antigo que perdeu a lease deixa de poder persistir. Uma nova execução pode reclamar a conexão após a expiração e marcar a execução anterior como falha. Conexões distintas podem avançar independentemente.

Os limites padrão por conexão são 100 consultas lógicas, 100 páginas por catálogo e 55 segundos entre inícios de consultas, com controle por `CODEFINANCE_SYNC_MAX_CALLS`, `CODEFINANCE_SYNC_MAX_CATALOG_PAGES` e `CODEFINANCE_SYNC_BUDGET_MS`. As requisições externas da última chamada e suas retentativas recebem cancelamento ao atingir o prazo. O tempo de uma transação PostgreSQL já iniciada e a gravação do resultado da execução têm orçamentos próprios. Os cursores dos lançamentos permitem retomada após um limite. Catálogos interrompidos por limite são repetidos para confirmar a lista completa. Programe orçamentos menores que o tempo total do executor ao integrar com uma infraestrutura serverless.

O status do item e a defasagem da instituição são distintos da última importação do Code Finance. Execuções podem ficar em andamento, concluir, terminar parcialmente ou falhar. Consentimento expirado, falha de autenticação, rede e indisponibilidade ficam identificáveis. A coleta consulta o que está disponível na Pluggy e preserva nulos e registros anteriores. Mensagens de erro, identificadores, quantias e payloads não são expostos no log. [Exploração da Pluggy](integrations/DATA_DISCOVERY.md)

## Execução real futura

A página de Contas oferece uma Server Action por conexão. A sessão resolve o UUID do proprietário e o servidor verifica o ambiente, o perfil PostgreSQL, o cadastro da conexão e a lista privada de itens antes de contatar o provedor. A ação depende de `CODEFINANCE_ALLOW_REAL_SYNC=true` em ambiente pessoal. O botão explica o bloqueio nos demais perfis. O orçamento externo da ação é de 15 segundos dentro de um limite de execução configurado para 30 segundos; os leases, checkpoints e resultados sanitizados usam o motor existente. O prazo e a retomada devem ser verificados na futura hospedagem. A fase foi executada sem importar dados reais.

`npm run sync:real` exige ambiente e perfil pessoal isolados, `CODEFINANCE_ALLOW_REAL_SYNC=true`, `CODEFINANCE_SYNC_USER_ID` e itens explicitamente cadastrados no banco para esse titular e no ambiente. A fase atual só prepara o caminho. O comando de migrations de desenvolvimento bloqueia uso pessoal. A inicialização explícita do perfil pessoal registra o proprietário e as conexões autorizadas. [Procedimento pessoal](AUTHENTICATION.md) Fora dessas condições, o comando recusa a execução antes de contatar a Pluggy.
