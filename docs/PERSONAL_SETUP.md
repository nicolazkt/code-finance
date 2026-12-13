# Preparação da instância pessoal

O procedimento foi validado com PostgreSQL 17 descartável e dados sintéticos. O ambiente pessoal usa um projeto Neon dedicado. A ativação da primeira importação ocorre após a validação do login na implantação e autorização do proprietário.

## 1. Preparação do banco pessoal

Use o projeto dedicado `code-finance-personal` (`purple-mouse-98376456`), PostgreSQL 17 em São Paulo (`aws-sa-east-1`). O destino é a branch `personal` (`br-steep-cell-b61ozw8p`), banco `codefinance_personal`, role `codefinance_personal_owner` e host direto `ep-jolly-morning-b6y82ftk.c-2.sa-east-1.aws.neon.tech`. O projeto de desenvolvimento mantém sua branch, banco e credenciais próprios. [Gerenciar bancos](https://neon.com/docs/manage/databases)

## 2. Configuração das variáveis

Use `.env.personal` na raiz do repositório. O Git ignora esse arquivo. O comando usa apenas as variáveis do arquivo selecionado. Arquivos como `.env.personal` e `.env.personal.<sufixo>` são válidos. A opção `--use-process-env` seleciona deliberadamente o ambiente do processo, como no CI descartável. Preserve o `.env.local` para desenvolvimento. Defina `AUTH_URL` assim que a origem canônica HTTPS do projeto Vercel estiver confirmada.

```dotenv
CODEFINANCE_DB_ENV=personal
CODEFINANCE_DB_HOST=<hostname-sem-pooler-da-branch-pessoal>
DATABASE_URL=<url-pooled-do-banco-pessoal-com-sslmode=require>
DIRECT_URL=<url-direta-do-mesmo-endpoint-banco-e-role-com-sslmode=require>
AUTH_URL=https://<host-canonico-da-instancia>
AUTH_SECRET=<segredo-exclusivo-de-sessao>
CODEFINANCE_OWNER_EMAIL=<email-do-proprietario>
CODEFINANCE_ALLOWED_EMAILS=<mesmo-email-do-proprietario>
AUTH_GOOGLE_ENABLED=false
PLUGGY_ITEM_IDS=<ids-aprovados-separados-por-virgula>
PLUGGY_CLIENT_ID=<id-meu-pluggy>
PLUGGY_CLIENT_SECRET=<segredo-meu-pluggy>
CODEFINANCE_ALLOW_REAL_SYNC=false
CODEFINANCE_HISTORY_DAYS=90
# Opcionais para Fase 09 (manter desativados até autorização explícita em Production):
CODEFINANCE_AUTO_SYNC_ENABLED=false
CRON_SECRET=<segredo-aleatorio-minimo-32-caracteres>
VAPID_PUBLIC_KEY=<chave-publica-vapid-url-safe>
VAPID_PRIVATE_KEY=<chave-privada-vapid-url-safe>
VAPID_SUBJECT=mailto:<contato-do-proprietario>
```

Gere `AUTH_SECRET` no terminal privado com `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))"` e guarde-o no arquivo privado. Deixe `PLUGGY_ITEM_IDS` vazio para provisionar sem conexões ou informe até cinco IDs aprovados. As credenciais da Pluggy são exigidas quando a importação for habilitada. O aplicativo verifica TLS, endpoint e perfil `PERSONAL`. O cliente usa um pool TCP de até quatro conexões por processo. [Pooling Neon](https://neon.com/docs/connect/connection-pooling)

## 3. Aplicação das migrations

A inicialização da etapa 4 aplica as migrations versionadas no banco vazio e grava o perfil pessoal. Para atualizar um banco pessoal existente, valide o commit no CI, confira o endpoint e a política de restauração do Neon, suspenda a importação durante a atualização e execute os comandos com a revisão que será implantada.

```powershell
npm run db:check -- --env-file .env.personal
npm run db:migrate:personal -- --env-file .env.personal
npm run db:check -- --env-file .env.personal
```

O comando de atualização usa a URL direta, exige perfil pessoal e recusa tabelas desconhecidas, proprietários incompatíveis e fixtures. Ele aplica migrations pendentes com `prisma migrate deploy`. Revise o SQL de cada migration futura, preserve as decisões financeiras e verifique o efeito sobre o banco descartável antes de aplicar a mesma revisão no pessoal.

## 4. Provisionamento do proprietário

Confirme manualmente a branch, o banco vazio, a role e o e-mail antes de executar. O comando aplica as migrations, cria o perfil `PERSONAL` e provisiona um proprietário autorizado. Também registra os itens listados na etapa 2, se houver.

```powershell
npm run auth:init-personal -- --confirm-empty-personal --env-file .env.personal
npm run db:check -- --env-file .env.personal
```

## 5. Definição da senha

Execute em um terminal interativo e informe a senha quando solicitada.

```powershell
npm run auth:password -- --confirm-password-change --env-file .env.personal
```

Use senha longa e exclusiva, preferencialmente gerada e armazenada em um gerenciador. O mínimo é de oito caracteres, com suporte a senhas longas e sem combinações obrigatórias de caracteres. A alteração revoga as sessões anteriores. A sessão tem validade absoluta de oito horas. [Autenticação](AUTHENTICATION.md)

## 6. Registro das conexões autorizadas

Confira o consentimento de cada Item ID na Pluggy. Se o cadastro inicial foi feito sem itens ou se o proprietário aprovar outro, atualize `PLUGGY_ITEM_IDS` em `.env.personal` e repita o comando da etapa 4 com o mesmo proprietário. O cadastro é idempotente e não acessa o provedor. Para suspender a coleta de um item, retire-o da lista local e da lista Production antes da próxima execução. O histórico registrado permanece no banco.

## 7. Primeira importação

Após autorização específica, configure as credenciais Pluggy e habilite temporariamente `CODEFINANCE_ALLOW_REAL_SYNC=true` no arquivo pessoal. A janela de 90 dias é uma solicitação inicial. A Pluggy documenta até 12 meses de transações de contas, com cobertura efetiva dependente da instituição e do recurso. Escolha antes da primeira carga `CODEFINANCE_HISTORY_DAYS=180`, por exemplo, se a fonte oferecer esse histórico. O limite local de configuração é 1.096 dias. Aumente o volume de forma gradual e mantenha a mesma data final opcional `CODEFINANCE_SYNC_THROUGH=AAAA-MM-DD` enquanto retoma uma primeira carga longa. Depois que o checkpoint avança, a sincronização usa a janela incremental, com sobreposição padrão de sete dias. [Transações na Pluggy](https://docs.pluggy.ai/pt/docs/products/transactions)

```powershell
npm run sync:real -- --env-file .env.personal
```

Repita o mesmo comando após resultado parcial para continuar. Ajuste `CODEFINANCE_SYNC_MAX_CALLS`, `CODEFINANCE_SYNC_MAX_CATALOG_PAGES` ou `CODEFINANCE_SYNC_BUDGET_MS` conforme o resultado, a cobertura e os limites da Pluggy. Reserve pelo menos duas chamadas por conexão para permitir que uma consulta de produto avance após verificar o item. Retorne a flag a `false` quando terminar, até autorizar outra coleta. A importação usa os dados já disponíveis na Pluggy. Os snapshots começam na data em que cada saldo ou posição foi observado. [Sincronização](SYNCHRONIZATION.md)

## 8. Validação financeira

Confira localmente ou na interface privada. Conserve valores, identificadores e capturas fora do GitHub.

- Confira se a quantidade de conexões corresponde ao cadastro autorizado e verifique consentimento e atualização informada pela instituição.
- Compare o número de contas bancárias, cartões, transações, faturas e posições de investimento com a fonte, por instituição e recurso.
- Confira períodos inicial e final dos lançamentos, faturas ausentes e possíveis lacunas de histórico.
- Compare saldos individuais, moedas e limites de cartão. Registre um campo ausente como indisponível quando a fonte não informar o valor.
- Revise movimentações não classificadas, possíveis duplicidades, transferências entre contas e pagamentos de fatura.
- Confirme com evidência do proprietário a semântica dos saldos do Itaú e Nubank e dos valores de investimentos antes de consolidar patrimônio líquido. [Regras financeiras](FINANCIAL_RULES.md)

## 9. Implantação na Vercel

Use o plano Hobby para uso pessoal não comercial e confira as cotas no painel. O repositório fixa o Node.js 24.x em `package.json`. O `vercel.json` habilita o Fluid Compute, seleciona São Paulo (`gru1`) e executa a geração do Prisma Client antes do build. Aplique migrations pelo terminal conforme a etapa 3. [Hobby](https://vercel.com/docs/plans/hobby) · [Node.js](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) · [Configuração Vercel](https://vercel.com/docs/project-configuration/vercel-json)

Para validar o primeiro login, cadastre somente em **Production** `DATABASE_URL` pooled, `CODEFINANCE_DB_HOST`, `CODEFINANCE_DB_ENV=personal`, `AUTH_URL` com a origem canônica HTTPS, `AUTH_SECRET`, `CODEFINANCE_ALLOWED_EMAILS`, `AUTH_GOOGLE_ENABLED=false` e `CODEFINANCE_ALLOW_REAL_SYNC=false`. Habilite a exposição das variáveis de sistema da Vercel e marque os segredos como sensíveis. Após implantar, confira o redirecionamento sem sessão, o login nativo, o cookie Secure, a saída e o bloqueio do botão de sincronização em Contas. Mantenha as credenciais da Pluggy e `DIRECT_URL` no terminal privado nessa etapa. Previews, CI e demonstrações devem permanecer sem credenciais pessoais. [Ambientes](https://vercel.com/docs/environment-variables) · [Variáveis sensíveis](https://vercel.com/docs/environment-variables/sensitive-environment-variables)

Mantenha o Fluid Compute habilitado. No Hobby, a documentação indica 2 GB, 1 vCPU e duração máxima de 300 segundos com Fluid Compute. Contas configura 120 segundos de duração da função, com 45 segundos para chamadas à Pluggy e até 20 segundos por transação de banco. A folga permite persistir a última página e encerrar a execução. A configuração legada permite até 60 segundos e é insuficiente para esse orçamento. Teste a retomada com páginas cheias e partida a frio. Para páginas que excedam o orçamento da interface, retome pela CLI da etapa 7 com a mesma conexão. [Limites de funções](https://vercel.com/docs/functions/limitations) · [Configuração de duração](https://vercel.com/docs/functions/configuring-functions/duration)

Em Windows com Node.js 24.15.0, uma derivação scrypt sintética levou 229 ms com pico de RSS do processo de 192 MiB. Duas derivações concorrentes levaram 243 ms com pico de 320 MiB. Repita a medição na Vercel, incluindo a memória do aplicativo e o tempo de autenticação, antes de colocar dados reais. Abuso distribuído pode esgotar a janela global ou da identidade do proprietário em janelas consecutivas. Antes de expor a URL, verifique se o acesso do proprietário pode ser restrito com uma regra WAF por origem. Confira as regras disponíveis no Hobby e teste o login do proprietário após configurar o controle. [Autenticação](AUTHENTICATION.md) · [Vercel WAF](https://vercel.com/docs/vercel-firewall/vercel-waf)

## 10. Recuperação de falhas

- Destino incorreto ou perfil inesperado. Interrompa e confira branch, role, URLs, host e arquivo selecionado. Em caso de dúvida sobre os dados existentes, preserve o banco para inspeção.
- Migration falhou. Preserve o histórico, confira a migration pendente e o registro de execução do Prisma de forma privada. Valide a correção em PostgreSQL descartável antes de retomar no pessoal. Evite redefinir o banco ou marcar migrations como aplicadas sem verificar o estado.
- Sincronização parcial ou encerramento abrupto. Consulte o estado e repita após liberar a execução anterior. A lease expira em cinco minutos e protege contra gravações de um processo antigo. Páginas já confirmadas ficam no banco. Cursor vencido reinicia somente o recurso afetado.
- Consentimento vencido ou instituição indisponível. Atualize o consentimento quando necessário e aguarde a coleta da origem. Dados anteriores permanecem disponíveis e os estados indicam defasagem ou indisponibilidade.
- Credencial exposta. Desabilite a sincronização e rotacione o segredo correspondente na origem e nos ambientes autorizados. Trocar a senha pelo comando da etapa 5 revoga as sessões anteriores.
