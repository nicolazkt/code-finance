# Contribuindo com o Code Finance

Obrigado pelo interesse em contribuir com o **Code Finance**! Este guia organiza os padrões técnicos, o fluxo de desenvolvimento local e os critérios de qualidade do projeto.

## Antes de começar

- Leia o [Código de Conduta](CODE_OF_CONDUCT.md) e a [Política de Segurança](SECURITY.md).
- Consulte a documentação relevante antes de propor mudanças estruturais:
  - [Arquitetura](docs/ARCHITECTURE.md)
  - [Regras Financeiras](docs/FINANCIAL_RULES.md)
  - [Sistema Visual](docs/DESIGN_SYSTEM.md)
  - [Banco de Dados](docs/DATABASE.md)
- Para mudanças maiores ou novas capacidades, abra primeiro uma issue para alinhar escopo e desenho.

## Ambiente local de desenvolvimento

Pré-requisitos: **Node.js 24+**, **npm 10+** e **Docker** (para PostgreSQL 17 descartável).

```bash
# 1. Instale dependências
npm ci

# 2. Suba o PostgreSQL local de demonstração
docker compose -f docker-compose.demo.yml up -d

# 3. Provisione o ambiente demonstrativo completo (100% fictício)
npm run demo:setup

# 4. Inicie o servidor de desenvolvimento
npm run dev
```

Acesse `http://localhost:3000/login` e entre com as credenciais sintéticas exibidas pelo comando `npm run demo:setup`.

Para reiniciar o banco demonstrativo a qualquer momento:

```bash
npm run demo:reset -- --confirm-demo-reset
```

## Padrões de engenharia

- **Arquitetura**: monólito modular em Next.js App Router com TypeScript estrito, Server Components por padrão e interatividade isolada em componentes cliente.
- **Regras financeiras puras**: cálculos de fluxo, faturas, assinaturas, saúde financeira, investimentos e metas pertencem a `src/domain/finance/` usando `decimal.js` (nunca aritmética binária flutuante para dinheiro).
- **Segurança e privacidade**:
  - Nunca versione arquivos `.env*`, credenciais, dumps ou dados financeiros reais.
  - Aplique validação de entrada (Zod) e checagem de autorização por `userId` no servidor perto da leitura/mutação.
  - Respeite `valuesHidden` (ocultação de valores no servidor) em qualquer novo dado ou gráfico.
- **Interface**: utilize os tokens semânticos de `docs/DESIGN_SYSTEM.md`, preserve responsividade de `320px` a `1440px+`, navegação por teclado, `prefers-reduced-motion` e os três modos de aparência (Claro, Escuro e Preto puro).

## Verificações obrigatórias antes de abrir PR

Execute localmente todas as checagens aplicadas pela CI:

```bash
npm run db:validate
npm run format:check
npm run typecheck
npm run lint
npm test
npm run build
```

Quando a mudança afetar interface, rotas autenticadas ou fluxos de banco, valide também:

```bash
npm run test:integration
npm run test:e2e
```

## Fluxo de Pull Request

1. Crie uma branch descritiva a partir de `main` (ex.: `feat/nome-curto`, `fix/nome-curto`, `docs/nome-curto`).
2. Mantenha commits limpos, objetivos e sem arquivos não relacionados.
3. Preencha o template de Pull Request informando o contexto, como testou e capturas de tela (com dados estritamente fictícios) quando houver mudança visual.
4. Garanta que a documentação afetada foi atualizada junto do código.
