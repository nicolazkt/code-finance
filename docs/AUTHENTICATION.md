# Autenticação e acesso privado

O Code Finance usa Auth.js com o provider Credentials e um único proprietário provisionado no `User` financeiro. A área privada, os handlers e as consultas verificam a sessão e a autorização no servidor. O build e as páginas públicas funcionam sem configuração privada.

## Desenvolvimento com e-mail e senha

1. Preserve o `.env.local` existente. Use a branch Neon `development`, com `CODEFINANCE_DB_ENV=development`, `CODEFINANCE_DB_HOST` igual ao host direto confirmado e `DATABASE_URL` da branch. Mantenha as variáveis da Pluggy.
2. Preencha as variáveis abaixo. Use o mesmo endereço canônico em `CODEFINANCE_OWNER_EMAIL` e na lista de acesso. Escolha uma senha de desenvolvimento própria, dedicada à instância.

| Variável                     | Valor                                                                   |
| ---------------------------- | ----------------------------------------------------------------------- |
| `AUTH_URL`                   | `http://localhost:3000`, ou a origem HTTPS canônica no ambiente pessoal |
| `AUTH_SECRET`                | Segredo aleatório exclusivo do ambiente                                 |
| `CODEFINANCE_ALLOWED_EMAILS` | Lista explícita de endereços separados por vírgula                      |
| `CODEFINANCE_OWNER_EMAIL`    | Endereço do proprietário provisionado                                   |
| `AUTH_GOOGLE_ENABLED`        | `false` por padrão                                                      |

Gere o segredo com `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` e guarde o resultado no arquivo privado.

3. Em um terminal interativo, execute os comandos a seguir. O segundo pede a senha e a confirmação sem eco. Use pelo menos 8 caracteres, respeitando o máximo de 256 unidades de texto UTF-16. São aceitos espaços e caracteres Unicode, sem exigir maiúsculas, números ou símbolos.

```sh
npm run db:migrate
npm run auth:owner -- --confirm-development-owner
npm run dev
```

4. Abra `http://localhost:3000/login` e entre com a conta provisionada. No PowerShell, use `npm.cmd` se a política local bloquear o shim `.ps1`.

Para redefinir a senha do proprietário existente, confira o perfil e o endpoint e execute `npm run auth:password -- --confirm-password-change`. O terminal pede a nova senha e confirmação. A versão da sessão sobe na mesma atualização do hash, invalidando sessões anteriores dos dois métodos.

## Sessão e tentativas

O PostgreSQL guarda um hash scrypt assíncrono versionado com N=131072, r=8, p=1 e salt aleatório de 16 bytes. A verificação usa comparação em tempo constante e faz uma derivação de custo equivalente quando a identidade é desconhecida ou desautorizada. A interface usa a mesma mensagem para credenciais inválidas, ausência de conta e limite atingido. [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

O PostgreSQL reserva tentativas antes da derivação. As janelas duram cinco minutos, com até 8 tentativas por grupo de identidade, 12 por grupo de origem quando a origem vem da Vercel e 30 no total. Os grupos HMAC têm cardinalidade limitada e o banco não guarda e-mails, endereços IP nem senhas nessas linhas. As reservas são atômicas. Bloqueios expiram sem intervenção. O processo limita o número de derivações simultâneas para proteger sua memória. [Cabeçalhos de origem da Vercel](https://vercel.com/docs/headers/request-headers)

O cookie de sessão contém JWT criptografado, com `HttpOnly`, `SameSite=Lax` e `Secure` em HTTPS. A expiração absoluta é de oito horas. O servidor revalida UUID, método, versão, lista de acesso e vínculo atual a cada sessão. A resposta ao navegador inclui somente o e-mail e os metadados públicos da sessão. A remoção do e-mail da lista revoga acesso enquanto ele estiver desautorizado. Para invalidar permanentemente sessões anteriores antes de voltar a autorizar o endereço, redefina a senha. O logout apaga o cookie. As Server Actions validam a origem no Next.js, os endpoints do Auth.js exigem CSRF nas operações aplicáveis e os redirecionamentos aceitam apenas destinos canônicos.

O projeto mantém Auth.js `next-auth@5.0.0-beta.32`, JWT e nenhum adapter que conflite com `Account` financeiro. As declarações da versão beta usam `skipLibCheck` e o código da aplicação continua em TypeScript estrito.

## Google OAuth opcional

A implementação está preservada; a configuração do Google Cloud e o login com conta real ficam para uma atualização futura. Por padrão, o botão fica desabilitado e as rotas Google não iniciam o fluxo.

Para habilitar depois, configure Branding e Audience na Google Auth Platform e crie um cliente OAuth **Web application**. Se o aplicativo externo estiver em teste, inclua o e-mail na lista de testadores. Configure o callback correspondente em **Authorized redirect URIs**. O campo **Authorized JavaScript origins** pode ficar vazio porque o servidor faz a troca de código.

| Ambiente                 | Callback                                                  |
| ------------------------ | --------------------------------------------------------- |
| Desenvolvimento local    | `http://localhost:3000/api/auth/callback/google`          |
| Instância pessoal futura | `https://<dominio-da-instancia>/api/auth/callback/google` |

Defina `AUTH_GOOGLE_ENABLED=true`, `AUTH_GOOGLE_ID` e `AUTH_GOOGLE_SECRET`. Use clientes separados por ambiente. O fluxo mantém PKCE, state, nonce e os escopos `openid email`. O Google deve confirmar `email_verified`; o `sub` precisa corresponder ao identificador da conta OAuth e vincula somente o proprietário já provisionado. Tokens do Google ficam fora do banco. Desativar o provider invalida o acesso por sessões Google enquanto estiver desativado. [Google no Auth.js](https://authjs.dev/getting-started/providers/google)

## Banco pessoal futuro

1. Após autorização para preparar a instância pessoal, selecione branch e banco vazios e isolados. Configure `CODEFINANCE_DB_ENV=personal`, `CODEFINANCE_DB_HOST` e `DATABASE_URL` próprias. Se usar `DIRECT_URL`, aponte para a mesma branch, banco e role.
2. Configure a origem HTTPS, os segredos exclusivos, o e-mail autorizado e o do proprietário. Para registrar conexões já autorizadas, preencha `PLUGGY_ITEM_IDS`. Deixe vazio para iniciar sem conexões.
3. Confira o endpoint e execute `npm run auth:init-personal -- --confirm-empty-personal`. O comando aplica migrations aditivas, valida o perfil e inicializa `PERSONAL`, o proprietário e as conexões em transação. Em seguida, execute `npm run auth:password -- --confirm-password-change` para definir a senha no terminal.
4. Deixe `CODEFINANCE_ALLOW_REAL_SYNC` desabilitada durante a preparação. O cadastro de Item IDs registra a autorização sem consultar a Pluggy. Os comandos comuns de migration e de seed seguem bloqueados no perfil pessoal. Configure credenciais pessoais somente no ambiente de produção e mantenha previews isolados. [Banco de dados](DATABASE.md) · [Sincronização](SYNCHRONIZATION.md)
