# Orientações para agentes

- Siga o escopo da fase solicitada. Consulte [requisitos](docs/REQUIREMENTS.md) e [roadmap](docs/ROADMAP.md) antes de introduzir uma capacidade nova.
- Mantenha o monólito modular no App Router com TypeScript estrito. Use Server Components por padrão e isole interatividade em componentes cliente. Consulte os limites de importação em [arquitetura](docs/ARCHITECTURE.md).
- Coloque regras financeiras puras no domínio. Antes de alterar classificação, patrimônio, reconciliação ou sincronização, leia as [regras financeiras](docs/FINANCIAL_RULES.md) e cubra os casos afetados com testes.
- Use tokens semânticos do [sistema visual](docs/DESIGN_SYSTEM.md) e valide contraste, foco, responsividade e ambos os temas ao alterar a interface.
- Mantenha credenciais, dados reais e logs sensíveis fora do Git, das páginas, dos testes e das capturas. Antes de adicionar leitura ou escrita financeira, aplique autorização no servidor e isolamento de ambientes conforme [segurança](docs/SECURITY.md).
- Evite dependências sem consumidor e mantenha o lockfile atualizado junto de mudanças no manifesto. Consulte as fontes oficiais e verifique compatibilidade com Node.js 24.
- Execute `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build` e `npm run test:e2e`. A instalação inicial do browser usa `npx playwright install chromium`.
- Confira o diff e os arquivos destinados ao Git em busca de segredos e dados reais. Atualize a documentação afetada e descreva recursos planejados como futuros. Publique a aplicação ou conecte infraestrutura somente mediante autorização.
- Execute mudanças no cliente Meu Pluggy com `npm run pluggy:check -- --fixtures`. Mantenha as operações de produto somente leitura e imprima apenas contagens, tipos e estados sanitizados. Registre o nível de evidência conforme a [descoberta de dados](docs/integrations/DATA_DISCOVERY.md).
- Execute `npm run db:validate` e valide migrations com PostgreSQL 17 descartável no CI. A branch Neon development recebe somente migrations e dados sintéticos. Preserve a configuração privada em `.env.local`. [Banco de dados](docs/DATABASE.md)
- Mantenha as chamadas da Pluggy fora das transações PostgreSQL. Persista página e checkpoint juntos e valide autorização, lease e ambiente ao gravar. Consulte [sincronização](docs/SYNCHRONIZATION.md) antes de alterar o motor.
- Proteja páginas, handlers e Server Actions perto da consulta ou mutação. Resolva identidade interna, vínculo Google e lista de acesso no servidor antes de usar a propriedade financeira. [Autenticação](docs/AUTHENTICATION.md).
- Use apenas contas e JWTs sintéticos em testes. Nunca copie credenciais ou dados do banco pessoal para desenvolvimento, demonstração ou previews.
