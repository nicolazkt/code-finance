# Code Finance

Projeto open source de gestão financeira pessoal da Code Fable. A primeira fase entrega uma página de desenvolvimento em português, a infraestrutura de validação e a documentação do futuro MVP. A página pode ser aberta localmente com temas claro, escuro e do sistema.

## Desenvolvimento local

Use Node.js 24 e npm. A fundação funciona sem arquivo de ambiente, banco ou credenciais. O arquivo [.env.example](.env.example) documenta nomes reservados para configuração futura.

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

## Documentação

- [Arquitetura](docs/ARCHITECTURE.md)
- [Requisitos e escopo do MVP](docs/REQUIREMENTS.md)
- [Roadmap](docs/ROADMAP.md)
- [Regras financeiras](docs/FINANCIAL_RULES.md)
- [Segurança e ambientes](docs/SECURITY.md)
- [Sistema visual](docs/DESIGN_SYSTEM.md)
- [Orientações para agentes](AGENTS.md)

## Licença

[MIT](LICENSE)
