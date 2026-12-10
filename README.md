# Code Finance

Projeto open source de gestão financeira pessoal da Code Fable. A primeira fase entrega uma página de desenvolvimento em português, a infraestrutura de validação e a documentação do futuro MVP. A página pode ser aberta localmente com temas claro, escuro e do sistema.

Repositório oficial no [GitHub](https://github.com/nicolazkt/code-finance).

## Desenvolvimento local

Use Node.js 24 e npm. A fundação funciona sem arquivo de ambiente, banco ou credenciais. O arquivo [.env.example](.env.example) documenta as variáveis do diagnóstico Pluggy e os nomes reservados para configuração futura.

```sh
npm ci
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000). No PowerShell, use `npm.cmd` ou `npx.cmd` se a política local bloquear os scripts `.ps1`.

## Validação

```sh
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

O Playwright usa o build em um servidor local na porta 3100 e executa os cenários em Chromium desktop e em um perfil móvel emulado. Use `npm run test:watch` durante o desenvolvimento e `npm run format` para aplicar o Prettier. O workflow [CI](.github/workflows/ci.yml) roda as mesmas verificações em pushes e pull requests e instala as dependências de sistema do Chromium no runner Linux.

## Diagnóstico Meu Pluggy

A Fase 02 oferece um diagnóstico local de leitura. Rode `npm run pluggy:check -- --fixtures` para usar dados sintéticos. Para uma conexão própria, preencha as três variáveis Pluggy em `.env.local` e execute `npm run pluggy:check`. As leituras verificadas em conexões reais e os limites dessa amostra estão no inventário de descoberta. [Guia de configuração](docs/integrations/PLUGGY.md)

## Persistência financeira e sincronização

A Fase 03 usa Prisma e PostgreSQL no servidor. A página provisória continua disponível sem banco. Para trabalhar no Neon existente, configure as variáveis de banco em `.env.local` e confira a branch development no painel. Execute `npm run db:migrate`, `npm run db:check` e `npm run db:seed`. `npm run sync:fixtures` reprocessa o cenário sintético. A importação real permanece desabilitada e os testes de integração usam o PostgreSQL temporário do CI. [Banco de dados](docs/DATABASE.md) · [Sincronização](docs/SYNCHRONIZATION.md)

## Login e acesso privado

A rota `/login` usa e-mail e senha definidos no terminal pelo proprietário. Google OAuth está implementado e desativado por padrão. `/app` exige sessão autorizada. Configure as variáveis mínimas, aplique `npm run db:migrate` e execute `npm run auth:owner -- --confirm-development-owner` antes do primeiro acesso. [Configuração e redefinição de senha](docs/AUTHENTICATION.md)

## Interface principal

A área autenticada inclui Contas com saldos e conexões, Transações com extrato filtrável e revisão manual, Cartões com limites e faturas e Configurações com perfil e tema. Veja as regras e a cobertura em [Regras financeiras](docs/FINANCIAL_RULES.md) e a organização da interface em [Sistema visual](docs/DESIGN_SYSTEM.md).

Para carregar meses de dados fictícios para o proprietário já provisionado no Neon `development`, aplique as migrations com `npm run db:migrate` e execute explicitamente:

```sh
npm run db:seed:owner -- --confirm-development-fixtures
```

O comando valida o perfil persistido `DEVELOPMENT` e pode ser repetido no mesmo mês sem duplicar lançamentos. Use o perfil de desenvolvimento e preserve as credenciais em `.env.local`. A operação real da interface fica bloqueada nesse perfil. [Sincronização](docs/SYNCHRONIZATION.md)

## Documentação

- [Arquitetura](docs/ARCHITECTURE.md)
- [Requisitos e escopo do MVP](docs/REQUIREMENTS.md)
- [Roadmap](docs/ROADMAP.md)
- [Regras financeiras](docs/FINANCIAL_RULES.md)
- [Segurança e ambientes](docs/SECURITY.md)
- [Preparação da instância pessoal](docs/PERSONAL_SETUP.md)
- [Sistema visual](docs/DESIGN_SYSTEM.md)
- [Descoberta de dados do Meu Pluggy](docs/integrations/DATA_DISCOVERY.md)
- [Orientações para agentes](AGENTS.md)

## Licença

[MIT](LICENSE)
