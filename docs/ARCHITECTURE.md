# Arquitetura

O Code Finance é um monólito modular full-stack em Next.js App Router. A interface oferece uma página pública e uma estrutura de navegação autenticada. A preferência de tema é uma interação local do navegador. O build funciona sem serviços externos e as fontes Geist são servidas pelo próprio Next.js a partir do pacote instalado.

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

O diagnóstico Meu Pluggy usa `src/config/pluggy-env.mts` e `src/server/integrations/pluggy/` a partir de um comando Node separado da aplicação web. `src/server/data/` implementa persistência e sincronização, com regras puras de classificação e interpretação em `src/domain/finance/`. O login e a área privada usam Auth.js Credentials, com Google opcional. Ambos os métodos usam o mesmo `User` financeiro e autorização em `src/server/auth/`. O PostgreSQL mantém a versão de sessão e reserva tentativas por janelas com atualização atômica. [Autenticação](AUTHENTICATION.md)

## Interface autenticada

Contas, Transações e Cartões usam seleções explícitas em `src/server/data/financial-workspace.mts` e autorização perto de cada leitura e mutação. O extrato usa cursores por data e UUID. O domínio concentra calendário, moedas e validação de candidatos a transferências. `financial-decisions.mts` persiste revisões e vínculos sem reescrever a origem. A apresentação usa Server Components; formulários com feedback usam `useActionState`.

O layout de `/app` monta o App Shell depois de verificar a sessão. A visão geral e Contas consultam `src/server/data/owner-overview.mts` pela função autenticada em `src/server/auth/access.ts`, junto da fronteira de dados. A consulta recebe o UUID resolvido no servidor, usa uma leitura consistente do PostgreSQL e devolve apenas contagens, estados de disponibilidade e a última sincronização concluída. Os dados ficam no escopo de cada requisição.

Os módulos compartilham o catálogo de destinos e o layout. A camada interativa da navegação observa a rota ativa e controla o menu nativo no mobile. As telas, o shell e os componentes de apresentação são renderizados no servidor. [Sistema visual](DESIGN_SYSTEM.md)

## Fluxo futuro

1. A interface aciona um Server Action ou Route Handler quando houver uma fronteira de escrita ou de HTTP.
2. A entrada no servidor valida a sessão, a autorização e o payload.
3. O caso de uso em domínio decide o comportamento. O código de aplicação chama a persistência e integrações necessárias, organizando a transação conforme o caso.
4. As camadas de dados e integração devolvem resultados normalizados. Os DTOs para a interface carregam somente os dados necessários à tela.

O domínio funciona com TypeScript puro e independe de React, Next.js, Prisma ou do SDK de um fornecedor. O código em `src/server/` permanece no servidor, com barreiras de importação server-only quando entrar em uso. Componentes cliente recebem dados serializáveis e usam React Hook Form e Zod quando houver formulários. Recharts entra com a primeira visualização que precisar de gráfico.

## Vercel e PostgreSQL

A persistência usa PostgreSQL no Neon, Prisma 7 e um adaptador Node.js compatível com a futura execução na Vercel. O motor usa leases persistentes e transações por página, mantendo chamadas externas fora das transações. A interface ainda não consome essa camada. [Modelo de dados](DATABASE.md) · [Motor de sincronização](SYNCHRONIZATION.md) · [Vercel Functions](https://vercel.com/docs/functions)
