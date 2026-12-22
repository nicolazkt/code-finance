# Banco de dados

A camada financeira roda somente no servidor Node.js. A aplicação web provisória continua funcionando sem configuração de banco. A Fase 03 usa o Prisma ORM 7 com o adaptador `@prisma/adapter-pg` e o driver `pg`. O cliente é gerado em `src/generated/prisma`. O código gerado fica fora do Git.

## Neon existente

Use o projeto **code-finance**, região de São Paulo, branch **development**, banco **codefinance** e role **codefinance_owner**. No painel do Neon, abra a conexão dessa branch e adicione ou atualize apenas as variáveis de banco em `.env.local`, preservando as da Pluggy.

| Variável              | Valor esperado                                                                                                                                                              |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`        | String PostgreSQL da branch development. Prefira o endpoint com pool para a aplicação Node e mantenha TLS habilitado.                                                       |
| `CODEFINANCE_DB_ENV`  | `development` nesse ambiente.                                                                                                                                               |
| `CODEFINANCE_DB_HOST` | Nome do host direto da mesma branch, sem usuário, senha, porta, caminho ou sufixo `-pooler`.                                                                                |
| `DIRECT_URL`          | Opcional. Quando presente, deve referir-se ao mesmo endpoint, banco e role. Em uma URL Neon com pool, o comando deriva o endpoint direto quando esta variável está ausente. |

O comando de migration usa a conexão direta. A configuração exige TLS remoto e verifica o certificado e o nome do host. O adaptador usa um pool TCP pequeno, com aquisição limitada. No uso futuro na Vercel, crie/reutilize um cliente por processo servidor, mantenha as sessões curtas e defina o orçamento de conexão de acordo com a concorrência. [Pooling do Neon](https://neon.com/docs/connect/connection-pooling) · [Configuração do Prisma](https://www.prisma.io/docs/orm/v7/reference/prisma-config-reference)

O banco pessoal usa um projeto Neon dedicado e isolado (`<projeto-neon-pessoal>`). A inicialização e a atualização exigem seleção explícita de `.env.personal` e a atualização do perfil `PERSONAL` aplica migrations pendentes ao histórico existente. [Preparação da instância pessoal](PERSONAL_SETUP.md)

```sh
npm ci
npm run db:generate
npm run db:validate
npm run db:migrate
npm run db:check
npm run db:seed
npm run sync:fixtures
npm run sync:fixtures
```

`db:generate` e `db:validate` funcionam sem credenciais. `db:migrate` aplica migrations versionadas com `prisma migrate deploy`, inicializa o perfil do ambiente e recusa banco não gerenciado com tabelas existentes. A migration inicial é aditiva. Registre alterações seguintes em novas migrations versionadas. O seed cria um usuário fictício, duas conexões fictícias, categorias e uma obrigação. Em seguida, usa o motor e um transporte de fixtures para contas, cartões, faturas, transações e investimentos. O seed e a sincronização preservam os registros existentes.

O PostgreSQL temporário do GitHub Actions é exclusivo dos testes. A configuração de testes usa `CODEFINANCE_TEST_DATABASE_URL`, um host de loopback, o nome `codefinance_test` e perfil `TEST`. A configuração não usa o Neon de desenvolvimento como fallback. Os comandos locais de desenvolvimento precisam apenas da conexão Neon existente.

## Modelo

- `User` é a identidade interna. A migration de autenticação inclui e-mail e sub do Google opcionais e únicos. Os valores de autenticação dos registros sintéticos permanecem nulos. [Inicialização do proprietário](AUTHENTICATION.md) `BankConnection` pertence ao usuário e registra fonte, identidade externa, consentimento, atualização na instituição, última sincronização e lease.
- `Account` pertence a uma conexão e mantém a decisão opcional do proprietário sobre a inclusão das posições no saldo. `Transaction` e `CreditCardBill` pertencem a uma conta. `BillPayment` pertence a uma fatura.
- `Transaction` guarda categoria da origem, categoria efetiva, origem da decisão, classificação e revisão em campos distintos. `Category`, `CategorizationRule` e `TransactionLink` pertencem ao usuário. As regras do usuário têm estrutura persistente para uso posterior.
- `Investment` pertence a uma conexão. `InvestmentTransaction` pertence a uma posição. `Liability` pode ser manual e ter vínculo opcional com uma conexão.
- `BalanceSnapshot` e `InvestmentSnapshot` têm unicidade por entidade e dia civil da observação em São Paulo. A data de referência informada pelo fornecedor é mantida separadamente quando disponível. `DashboardCatalogObservation` registra por titular, conexão, recurso e data a composição comparável do catálogo completo e o subtotal em BRL quando todas as entidades relevantes foram observadas. A migration preserva snapshots anteriores sem inferir a cobertura dos catálogos antigos.
- `SyncRun` registra uma execução por conexão. `SyncCheckpoint` guarda disponibilidade, janela, cursor e avanço por recurso. `DatabaseProfile` identifica o ambiente do banco.

As chaves compostas com `userId` impõem propriedade nas referências financeiras. A chave externa é única no escopo da conexão ou da entidade pai. A fatura ligada a uma transação deve pertencer à mesma conta. O acesso programático aplica o escopo do proprietário em todas as buscas do motor. O schema armazena descrições privadas necessárias, sem documentos de contrapartes ou números de cartão.

## Precisão e calendário

Valores monetários individuais usam `NUMERIC(24,8)`, agregados dos catálogos usam `NUMERIC(36,8)`, quantidades e preços unitários usam `NUMERIC(30,12)` e taxas usam `NUMERIC(20,10)`. A fronteira valida a capacidade decimal e envia strings decimais para o Prisma. A classificação e os vínculos sintéticos usam aritmética decimal. Zero, valor negativo e ausência permanecem distintos.

A API Pluggy entrega números JSON, já interpretados como IEEE 754 pelo cliente. A conversão preserva a representação decimal canônica observável, rejeita inteiros fora da faixa segura e frações com mais de 15 algarismos significativos ou escala excedente. O parsing original ainda pode ter arredondado um token antes dessa verificação. Não derive precisão original do fornecedor dessa representação. Uma garantia mais forte exige um contrato decimal textual ou parsing que preserve o token numérico original.

Datas civis são `DATE` e preservam o dia contido na resposta. Timestamps com zona explícita são `TIMESTAMPTZ`. Um valor sem zona não tem instante inferido. `billForecastDate` é um período `YYYY-MM`, validado também no PostgreSQL. A observação de saldo usa o dia atual, sem preencher datas retroativas.

## Identidade e limitação de acesso

A migration da Fase 06 acrescenta `BankConnection.displayName` e os índices de extrato por titular, data e ID e de lançamentos por fatura. O nome amigável fica separado do nome informado pelo conector. A configuração do comando idempotente de dados para o proprietário de desenvolvimento está no [README](../README.md).

A migration de autenticação nativa adiciona `User.passwordHash`, `User.sessionVersion` e a tabela `LoginAttempt`. A mudança preserva os identificadores e registros financeiros. O hash do proprietário é definido por comando interativo depois da migration. Os contadores têm janelas expirantes e chaves limitadas, sem endereços em claro. [Configuração de autenticação](AUTHENTICATION.md)
