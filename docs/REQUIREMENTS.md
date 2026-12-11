# Requisitos

O Code Finance atende inicialmente uma pessoa, com acesso online por computador, tablet e celular. O código poderá ser público no GitHub sob licença MIT. A instância pessoal será privada.

## Fase 01

A fundação entrega inicialização local, página provisória em português, temas, tokens, ferramentas de qualidade, estrutura modular, CI e documentação. A página mostra o estágio de desenvolvimento e funciona sem credenciais. O MVP e os serviços abaixo são planejados.

## MVP futuro

| Módulo                               | Resultado esperado                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------- |
| Dashboard financeiro                 | Resumir patrimônio, posição e fluxo com período de referência e situação dos dados    |
| Contas bancárias e conexões          | Consolidar contas próprias, acompanhar consentimento e mostrar atualização            |
| Transações                           | Consultar, filtrar e classificar movimentações com preservação de ajustes manuais     |
| Cartões de crédito e faturas         | Consultar compras, estornos, fechamento e pagamentos sem duplicar despesas            |
| Investimentos                        | Consultar posições e movimentações e distinguir movimentação de capital de rendimento |
| Categorias e regras de categorização | Manter categorias e aplicar regras com precedência para escolhas manuais              |
| Orçamentos                           | Planejar limites por período e comparar consumo com a classificação financeira        |
| Metas financeiras                    | Acompanhar valores-alvo e progresso com data de referência                            |
| Relatórios e exportação CSV          | Consultar resultados por período e exportar os dados autorizados                      |
| Configurações e segurança            | Gerir preferências, acesso pessoal, conexões e estado das autorizações                |

Inteligência artificial poderá ser avaliada após o MVP inicial.

## Product Experience 2.0

A revisão do produto amplia a área privada com análises de Receitas, Despesas e Categorias, gráficos com navegação por teclado e toque, preferências persistidas por proprietário e insights calculados no servidor. A área de Saúde financeira explica indicadores parciais e exige cobertura adequada para apresentar uma pontuação. Orçamentos, metas e relatórios ficam fora da navegação principal até estarem disponíveis.

Compare períodos de mesma duração, preserve decisões manuais ao reprocessar e mostre a origem das sugestões. Na visualização protegida, envie apenas marcadores no lugar dos valores e omita payloads de gráficos financeiros. Use pontos observados e mantenha o fluxo acumulado separado das séries patrimoniais.

## Acesso privado

A Fase 04.1 disponibiliza login por e-mail e senha, logout e uma área privada. A integração Google OAuth permanece desativada por padrão, com ativação e validação real adiadas. A instância usa proprietário provisionado e lista explícita de e-mails autorizados. A Fase 05 adiciona a navegação privada, preferências de tema, identificação da conta e leitura autorizada de contagens e estados das conexões. Os cálculos e fluxos dos módulos financeiros estão planejados. [Autenticação](AUTHENTICATION.md)

## Meu Pluggy

A Fase 06 disponibiliza contas por conexão, extrato paginado com filtros e revisão e cartões com faturas informadas e previsões separadas. A Fase 07 acrescenta o dashboard com totais parciais e snapshots observados, o módulo de investimentos, regras de categoria e sincronização em lote. A sincronização manual depende do perfil pessoal e de autorização explícita.

A aplicação usa o conector Meu Pluggy para leitura gratuita dos próprios dados no contexto pessoal. O diagnóstico local e as fixtures estão disponíveis. A primeira importação real foi executada exclusivamente no banco pessoal e a coleta pela interface permanece condicionada à configuração de produção. O PostgreSQL guarda os dados necessários ao funcionamento, incluindo classificações e ajustes manuais. Use Client ID e Client Secret exclusivamente no servidor para obter a chave temporária conforme o guia. Persista os identificadores das conexões autorizadas, pois a listagem geral de itens tem restrições para esse tipo de acesso. [Guia oficial da Pluggy](https://docs.pluggy.ai/pt/docs/guides/meu-pluggy-personal-use) · [Guia de acesso via API](https://meu.pluggy.ai/api-guide)

- Percorra toda a paginação. Só marque uma janela ou recurso como atualizado após concluir suas páginas. Guarde checkpoints para retomar após falhas.
- Escopo de unicidade por fonte, entidade e identificador externo, com a identidade da conexão ou conta quando o ID for local a esse contexto. Garanta a unicidade no banco e atualize de forma transacional para suportar reprocessamento e concorrência.
- Registre estado, última sincronização bem-sucedida e erro operacional sanitizado. Use tentativas limitadas e espaçadas para falhas transitórias. Trate erros de autenticação e consentimento separadamente.
- Antes de interpretar uma lista vazia, verifique a condição e a validade da autorização. Se expirar ou for revogada, sinalize a necessidade de renovação e mantenha os dados anteriores com seu estado de atualização.
- Preserve categorias manuais durante reimportações. Contas e transações previamente válidas exigem reconciliação explícita antes de serem marcadas como removidas.
