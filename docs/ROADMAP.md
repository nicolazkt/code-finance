# Roadmap

| Etapa                                  | Escopo                                                                                                           | Situação                                                 |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Fase 01 — Fundação                     | App Router, página provisória, sistema visual, testes, CI e documentação                                         | Publicada na main                                        |
| Fase 02 — Meu Pluggy                   | Cliente Node.js de leitura, diagnóstico local, fixtures e descoberta de dados                                    | Validação real inicial concluída. Cobertura em avaliação |
| Fase 03 — Persistência e sincronização | Prisma, migrations, dados sintéticos, idempotência, controle de concorrência e retomada                          | Implementada com dados sintéticos                        |
| Fase 04 — Autenticação e segurança     | Google OAuth, autorização server-side, área privada provisória e inicialização controlada                        | Implementada. Login real depende das credenciais         |
| Fase 04.1 — Autenticação nativa        | E-mail e senha, revogação, limite persistente de tentativas e adoção da skill Apple Design                       | Implementada. Google desativado por padrão               |
| Fase 05 — Interface principal          | App Shell responsivo, sistema visual, navegação, configurações e leitura das conexões                            | Implementada. Cálculos financeiros planejados            |
| Fase 06 — Contas, transações e cartões | Contas e conexões, revisão e categorização, faturas, vínculo manual e sincronização protegida                    | Implementada com validação sintética                     |
| Fase 06.1 — Instância pessoal          | Bootstrap e migrations isoladas, retomada de catálogos e procedimentos de importação e hospedagem                | Preparação com validação sintética                       |
| Fase 07 — Dashboard e investimentos    | Primeira carga pessoal, subtotais financeiros, carteira, regras de categoria e sincronização em lote             | Em produção                                              |
| Product Experience 2.0                 | Interface, análises, categorias, personalização, inteligência local e saúde financeira                           | Publicada na main                                        |
| Product Experience 2.1                 | Refinamento visual, saúde financeira na home com personagem minimalista, sidebar, tema rápido e padronização     | Publicada na main                                        |
| Product Experience 2.2                 | Bento Grid, ilha de navegação flutuante mobile sem flickers, estimativa patrimonial acionável e mobile-first     | Publicada na main                                        |
| MVP                                    | Contas, transações, cartões, investimentos, categorias, orçamentos, metas, relatórios, configurações e dashboard | Planejada                                                |
| Operação                               | Validar instância pessoal privada na Vercel e demonstração pública em infraestrutura isolada                     | Planejada                                                |
| Pós-MVP                                | Avaliar funcionalidades de inteligência artificial                                                               | Fora do MVP                                              |

O MVP seguinte foi pausado para o Product Experience 2.0. Orçamentos, metas e relatórios permanecem planejados. O ambiente pessoal foi implantado com acesso privado e a primeira carga autorizada foi validada. Patrimônio líquido consolidado e agendamento diário dependem de evidência adicional de cobertura e operação.

A medição local do scrypt e a revisão do risco de bloqueio abusivo estão no guia pessoal. A medição na Vercel e a validação dos controles de acesso no plano Hobby dependem da implantação autorizada. A ativação e a validação real do Google OAuth seguem em uma etapa futura. [Preparação da instância pessoal](PERSONAL_SETUP.md)
