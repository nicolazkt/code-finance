# Descoberta de dados do Meu Pluggy

A descoberta da Fase 02 separa o contrato publicado na referência oficial, a execução local com fixtures e a observação de conexões próprias. O inventário orienta a modelagem futura de PostgreSQL.

## Documentação oficial

| Área                           | Campos e condições documentados                                                                                                                                                                                                                                                                                  |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Conexão                        | `connector` identifica a instituição ou conector informado. `status`, `executionStatus`, `lastUpdatedAt`, `consentExpiresAt` e `products` ajudam a interpretar sincronização e cobertura.                                                                                                                        |
| Recursos                       | `GET /items/{id}/resources` descreve a situação do consentimento Open Finance. A semântica da resposta vazia depende de `resourcesCollectedAt`.                                                                                                                                                                  |
| Contas                         | `type`, `subtype`, `currencyCode` e `balance`, com `bankData` e `creditData` quando disponíveis. A documentação distingue saldo disponível, limite usado e saldo de fatura por efeito do tipo de conta e do conector.                                                                                            |
| Transações                     | A referência descreve ID, data, valor, moeda, tipo, status, `paymentData`, `creditCardMetadata`, `operationType`, `createdAt`, `updatedAt` e os identificadores do provedor quando disponíveis. Alguns campos de enriquecimento, como categoria, dependem de plano ou cobertura.                                 |
| Cartões e faturas              | `creditData` inclui limites e datas quando informados. Faturas trazem `dueDate`, `billClosingDate`, `totalAmount` e `payments`; `creditCardMetadata` pode trazer `billId` e dados de parcelas.                                                                                                                   |
| Investimentos                  | Posições podem trazer tipo, subtipo, emissor, instituição quando informada, saldo, valor aplicado, vencimento, taxa e indexador. No Open Finance, campos de rentabilidade realizada como `amountProfit` e `annualRate` podem ser nulos. Taxa contratada e rentabilidade realizada representam medidas distintas. |
| Movimentações de investimentos | A referência v2 descreve `type`, `movementType`, `date` e valores brutos ou líquidos quando disponíveis.                                                                                                                                                                                                         |

[Conexão](https://docs.pluggy.ai/en/reference/items/items-retrieve) · [Recursos](https://docs.pluggy.ai/en/reference/items/items-resources) · [Contas](https://docs.pluggy.ai/en/docs/products/accounts) · [Transações](https://docs.pluggy.ai/en/docs/products/transactions) · [Faturas](https://v2.docs.pluggy.ai/en/reference/bill/bills-list) · [Investimentos](https://docs.pluggy.ai/en/docs/products/investments) · [Movimentações](https://docs.pluggy.ai/en/docs/products/investment-transactions)

## Exercitado com fixtures

- Conta corrente, conta de pagamento simulada como `BANK/CHECKING_ACCOUNT` e cartão `CREDIT/CREDIT_CARD`, com saldo positivo e saldo efetivamente zero. A conta de pagamento é um cenário sintético com o subtipo documentado da conta, sem introduzir um valor novo no enum.
- Salário, despesa comum e duas pontas de transferência interna. No cartão há compra parcelada, pagamento de fatura e estorno. A fixture vincula os lançamentos à fatura pelo `billId`.
- A fixture de compra no cartão inclui `merchant.name`. A documentação informa que o estabelecimento é um campo opcional de enriquecimento. A Fase 07 aceita apenas o nome e ainda depende da cobertura de cada conexão para usar esse critério. [Estabelecimento na transação](https://docs.pluggy.ai/en/docs/products/transactions#transaction-merchant-schema)
- A Experiência 2.0 usa a taxonomia publicada para mapear rótulos de origem em inglês e português. A normalização de estabelecimento reconhece variações controladas do nome informado e descritores inequívocos, sem classificar um PIX genérico pelo sinal. As regras têm testes com dados sintéticos. A cobertura de cada campo no histórico pessoal depende do que já foi importado por conexão. [Categorias de transações](https://v1.docs.pluggy.ai/docs/transaction-categories)
- Entrada bancária positiva e saída bancária negativa, confrontadas com `type`. No cartão, a convenção documentada é compra positiva e pagamento ou crédito negativo. O diagnóstico compara os sinais em cada amostra sem reclassificar lançamentos.
- Posição de CDB, aplicação e resgate, com taxa contratada e rentabilidade ausente ou nula.
- Autorização expirada, recurso de consentimento indisponível, erro de acesso ao recurso de investimentos, coleção vazia e campos nulos ou ausentes.
- Autenticação simulada, paginação por cursor e numérica em testes, limites da amostra, recorte de datas e omissão de identificadores e valores na saída.

## Observação de conexões reais

- A leitura de contas, cartões, transações bancárias, faturas, posições e movimentações de investimentos funcionou em conexões pessoais. Consultas de cartão podem devolver uma coleção vazia com sucesso. O histórico de investimentos foi amostrado parcialmente e sua cobertura integral continua desconhecida.
- As transações bancárias analisadas seguiram a convenção documentada de sinais. Categoria e identificador de categoria estavam presentes na amostra. `providerCode`, `providerId` e `balance` podem chegar nulos. Posições de investimento podem apresentar `amountProfit` e `annualRate` nulos.
- A leitura de cartão confirmou `createdAt` e `updatedAt` como timestamps. `billForecastDate` é o período previsto da fatura em `YYYY-MM`; `billPostDate` é a data informada pela instituição para a postagem. A validação preserva a granularidade do período. A fixture cobre o período mensal e os testes rejeitam meses inválidos e datas completas nesse campo. [Transações por cursor](https://docs.pluggy.ai/en/reference/transaction/transactions-list-by-cursor) · [Campos de cartão](https://v2.docs.pluggy.ai/en/reference/transaction/transactions-Update)
- A cobertura declarada no consentimento pode incluir empréstimos. A referência geral documenta `GET /loans?itemId=...` e `GET /loans/{id}`. O guia pessoal não confirma a disponibilidade desses endpoints no proxy Meu Pluggy. A consulta direta permanece pendente, pois o estado do consentimento e a existência de contratos coletados são evidências distintas. [Listagem de empréstimos](https://docs.pluggy.ai/pt/reference/loan/loans-list) · [Uso pessoal](https://docs.pluggy.ai/pt/docs/guides/meu-pluggy-personal-use)

## Perguntas ainda abertas

- Como variam a janela histórica, a cobertura e os campos por tipo de produto? Há diferenças entre datas de compra, postagem, fechamento e liquidação?

- A compra e o pagamento carregam `billId`, `operationType` e outros vínculos estáveis? Estornos parciais têm referência útil à compra original?
- A contraparte, o identificador transacional do provedor e a referência de pagamento são suficientes para candidatos a transferências internas sem depender exclusivamente de descrição?
- O histórico de investimento cobre aplicação e resgate, e quais campos separam valor aplicado, resgate, taxas e remuneração? Quais IDs mudam após nova autorização?

Use somente resultados sanitizados ao atualizar esta página. A janela da amostra não determina o histórico completo do fornecedor.

## Implicações para regras futuras

Na interface, o nome reportado em `connector` é uma evidência do rótulo do conector. Como a integração pessoal não garante que esse rótulo identifique a instituição de origem, conexões sem nome local aparecem como instituição não confirmada. Um nome amigável definido pelo proprietário fica separado dos metadados técnicos. A Fase 06 não fez nova leitura de conexões reais.

A associação de compras, pagamentos, estornos e transferências exige vínculos sustentados por dados observados. Preserve a identidade das categorias manuais separadamente das categorias do fornecedor. Trate posições, passivos e movimentos de capital em registros distintos para o patrimônio. A futura persistência definirá escala e precisão fixa por campo antes de fazer cálculos. Os números JSON do cliente nesta fase servem para validação do contrato e contagem de sinais e não são persistidos. [Regras financeiras](../FINANCIAL_RULES.md)
