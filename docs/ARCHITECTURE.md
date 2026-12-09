# Arquitetura

O Code Finance é um monólito modular full-stack em Next.js App Router. A interface atual oferece uma página estática de apresentação. A preferência de tema é uma interação local do navegador. O build funciona sem serviços externos e as fontes Geist são servidas pelo próprio Next.js a partir do pacote instalado.

| Caminho                     | Responsabilidade                                                                       |
| --------------------------- | -------------------------------------------------------------------------------------- |
| `src/app/`                  | Rotas, layouts, metadados e estilos globais                                            |
| `src/components/`           | Componentes compartilhados, primitivas shadcn em `ui/` e controles de tema em `theme/` |
| `src/lib/`                  | Utilitários transversais usados pela interface                                         |
| `src/domain/`               | Regras e casos de uso financeiros por módulo                                           |
| `src/server/data/`          | Persistência PostgreSQL e consultas via Prisma                                         |
| `src/server/integrations/`  | Clientes externos e adaptação dos dados recebidos                                      |
| `src/server/auth/`          | Sessão, autorização e política de acesso                                               |
| `src/validation/`           | Esquemas de validação nas fronteiras da aplicação                                      |
| `src/config/`               | Configuração tipada por ambiente                                                       |
| `tests/unit/`, `tests/e2e/` | Testes unitários e de navegador                                                        |

O diagnóstico Meu Pluggy usa `src/config/pluggy-env.mts` e `src/server/integrations/pluggy/` a partir de um comando Node separado da aplicação web. O domínio, a persistência e a autenticação reservam fronteiras para os recursos futuros.

## Fluxo futuro

1. A interface aciona um Server Action ou Route Handler quando houver uma fronteira de escrita ou de HTTP.
2. A entrada no servidor valida a sessão, a autorização e o payload.
3. O caso de uso em domínio decide o comportamento. O código de aplicação chama a persistência e integrações necessárias, organizando a transação conforme o caso.
4. As camadas de dados e integração devolvem resultados normalizados. Os DTOs para a interface carregam somente os dados necessários à tela.

O domínio funciona com TypeScript puro e independe de React, Next.js, Prisma ou do SDK de um fornecedor. O código em `src/server/` permanece no servidor, com barreiras de importação server-only quando entrar em uso. Componentes cliente recebem dados serializáveis e usam React Hook Form e Zod quando houver formulários. Recharts entra com a primeira visualização que precisar de gráfico.

## Vercel e PostgreSQL

O runtime futuro será Node.js na Vercel, com PostgreSQL no Neon e Prisma. A aplicação manterá o estado persistente no banco. Use conexões adequadas ao modelo serverless e separe a execução de migrações dos handlers de produção. Sincronizações precisam de duração limitada, checkpoints persistentes e execução retomável. A Fase 01 usa o build padrão do Next.js. [Vercel Functions](https://vercel.com/docs/functions) · [Prisma no Neon](https://neon.com/docs/guides/prisma)
