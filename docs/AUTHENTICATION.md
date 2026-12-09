# Autenticação e acesso privado

O Code Finance usa Auth.js com Google OpenID Connect. O login vincula a sessão ao `User` financeiro já existente, por meio de um proprietário previamente provisionado. A aplicação solicita os escopos `openid` e `email`. O banco guarda o e-mail canônico e o identificador estável (`sub`) do Google quando a identidade autorizada faz login pela primeira vez. Senhas e tokens do Google não são armazenados.

## Google Cloud

1. No Google Cloud, selecione o projeto destinado ao ambiente em questão. Em **Google Auth Platform**, configure Branding e Audience. Com um aplicativo externo em teste, inclua a conta autorizada na lista de usuários de teste. Essa lista do Google controla o consentimento em modo de teste e a lista do Code Finance controla o acesso à instância.
2. Em **Clients**, crie um cliente OAuth do tipo **Web application**.
3. Em **Authorized redirect URIs**, cadastre exatamente o callback do ambiente:

| Ambiente                           | Callback                                                  |
| ---------------------------------- | --------------------------------------------------------- |
| Desenvolvimento local              | `http://localhost:3000/api/auth/callback/google`          |
| Instância pessoal futura na Vercel | `https://<dominio-da-instancia>/api/auth/callback/google` |

O fluxo usa redirecionamento e troca de código no servidor, por isso o campo **Authorized JavaScript origins** pode ficar vazio. Se você configurar uma origem, use somente a origem correspondente, como `http://localhost:3000`. Abra a aplicação local pelo mesmo host e porta cadastrados. Use clientes OAuth separados para desenvolvimento e produção. [OAuth para aplicações web](https://developers.google.com/identity/protocols/oauth2/web-server) · [Google no Auth.js](https://authjs.dev/getting-started/providers/google)

## Variáveis privadas

Adicione estas variáveis ao `.env.local` existente, preservando os valores de PostgreSQL e Pluggy. Na futura Vercel, reserve a configuração pessoal ao ambiente de produção. Previews ficam sem essas credenciais.

| Variável                                                    | Uso                                                                                                                                      |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `AUTH_URL`                                                  | Origem canônica da instância, sem caminho, query ou fragmento. Localmente, use `http://localhost:3000`. Na instância pessoal, use HTTPS. |
| `AUTH_SECRET`                                               | Segredo aleatório exclusivo do ambiente para o cookie de sessão. Gere com o comando abaixo.                                              |
| `AUTH_GOOGLE_ID`                                            | Client ID do OAuth Web.                                                                                                                  |
| `AUTH_GOOGLE_SECRET`                                        | Client Secret do OAuth Web.                                                                                                              |
| `CODEFINANCE_ALLOWED_EMAILS`                                | E-mails autorizados, separados por vírgula. Use o endereço exato da conta no Google.                                                     |
| `CODEFINANCE_OWNER_EMAIL`                                   | E-mail já autorizado a ser provisionado pelo comando administrativo.                                                                     |
| `DATABASE_URL`, `CODEFINANCE_DB_ENV`, `CODEFINANCE_DB_HOST` | Conexão, perfil e endpoint direto confirmado do banco associado ao ambiente.                                                             |

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Guarde o resultado diretamente em `AUTH_SECRET` no arquivo privado ou no gerenciador de segredos. Cada ambiente deve ter um segredo diferente. O login exige configuração válida e um perfil de banco correspondente. A página pública, a tela de login e o build seguem disponíveis sem configuração. [Deploy do Auth.js](https://authjs.dev/getting-started/deployment)

## Proprietário de desenvolvimento

Use o perfil `development` no banco de desenvolvimento e uma conta de teste autorizada. A inicialização cria somente um registro administrativo distinto dos usuários sintéticos. Os vínculos financeiros continuam baseados no UUID interno do `User`.

```sh
npm run db:migrate
npm run auth:owner -- --confirm-development-owner
npm run dev
```

Visite `http://localhost:3000/login`. O primeiro login só vincula um `sub` se o Google confirmar `email_verified`, se o `sub` corresponder ao identificador da conta OAuth e se o e-mail verificado estiver na lista de acesso e for o do proprietário provisionado. Depois do vínculo, o mesmo e-mail com outro `sub` é recusado. Remover o e-mail da lista revoga o acesso nas próximas checagens do servidor. O MVP tem um proprietário e não cria usuários em callbacks OAuth.

## Banco pessoal futuro

1. Após autorização para preparar a instância pessoal, selecione uma branch e um banco vazios, isolados de development, test e demo. Configure a conexão própria no ambiente privado. Use `CODEFINANCE_DB_ENV=personal`, o host direto conferido em `CODEFINANCE_DB_HOST` e as credenciais do mesmo endpoint. Se precisar de um `DIRECT_URL`, ele deve apontar para a mesma branch, banco e role.
2. Preencha `CODEFINANCE_OWNER_EMAIL` com o e-mail autorizado e mantenha `CODEFINANCE_ALLOWED_EMAILS` configurada. Se já houver conexões pessoais explicitamente autorizadas, informe os Item IDs em `PLUGGY_ITEM_IDS`. Deixe a variável vazia para inicializar com zero conexões.
3. Confira o endpoint no Neon e execute localmente `npm run auth:init-personal -- --confirm-empty-personal`. O comando aplica as migrations aditivas, verifica o perfil e inicializa `PERSONAL`, o proprietário e suas conexões registradas em uma transação PostgreSQL. Ele recusa outros perfis e dados sintéticos. O UUID do proprietário exibido no terminal é para uso administrativo local.
4. Configure o callback HTTPS antes de hospedar a instância. Mantenha `CODEFINANCE_ALLOW_REAL_SYNC` desabilitada durante a preparação. Registrar um Item ID não consulta a Pluggy e não importa dados bancários.

`db:migrate` e os comandos de seed e fixtures continuam bloqueados no perfil pessoal. Uma execução pessoal autorizada é um procedimento separado, e o PostgreSQL descartável da CI não utiliza credenciais Google ou Neon reais. [Banco de dados](DATABASE.md) · [Sincronização](SYNCHRONIZATION.md)

## Sessões e autorização

O projeto fixa `next-auth@5.0.0-beta.32`, compatível com Next.js 16 e com o fluxo App Router documentado pelo Auth.js. O pacote ainda está em beta. Suas declarações incluem referências a provedores opcionais que o projeto não usa. O TypeScript aplica modo estrito ao código da aplicação com `skipLibCheck` para declarações de bibliotecas. Não há adapter de autenticação que conflite com as contas financeiras `Account`. O cookie usa o JWT criptografado do Auth.js, flags `HttpOnly` e `SameSite=Lax` e `Secure` em HTTPS. O servidor aplica um limite absoluto de oito horas a partir do login e valida as claims, a lista e o vínculo no banco ao verificar a sessão.

As rotas OAuth usam CSRF do Auth.js e verificações de PKCE, state e nonce. As Server Actions usam a verificação de origem do Next.js e destinos fixos. Redirecionamentos de retorno aceitam somente destinos canônicos do próprio site. O logout remove o cookie no navegador. A lista de acesso e o vínculo do proprietário são reavaliados pelo servidor para sessões já abertas.

As páginas privadas e handlers exigem a identidade revalidada no servidor. Respostas de sessão ao navegador incluem o e-mail, mas os identificadores internos e do Google permanecem fora dessas respostas. Consultas financeiras futuras devem buscar pelo UUID da sessão em conjunto com o identificador do recurso. As páginas provisórias e a API de sessão não retornam dados financeiros. [Referência do Auth.js](https://authjs.dev/reference/nextjs) · [Migração para v5](https://authjs.dev/getting-started/migrating-to-v5)
