# Descoberta de dados do Meu Pluggy

A descoberta da Fase 02 separa o contrato publicado na referência oficial, a execução local com fixtures e a futura observação de conexões próprias. O inventário orienta a modelagem futura de PostgreSQL.

## Documentação oficial

| Área                           | Campos e condições documentados                                                                                                                                                                                                                                                                                  |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Conexão                        | `connector` identifica a instituição ou conector informado. `status`, `executionStatus`, `lastUpdatedAt`, `consentExpiresAt` e `products` ajudam a interpretar sincronização e cobertura.                                                                                                                        |
| Recursos                       | `GET /items/{id}/resources` descreve a situação do consentimento Open Finance. A semântica da resposta vazia depende de `resourcesCollectedAt`.                                                                                                                                                                  |
| Contas                         | `type`, `subtype`, `currencyCode` e `balance`, com `bankData` e `creditData` quando disponíveis. A documentação distingue saldo disponível, limite usado e saldo de fatura por efeito do tipo de conta e do conector.                                                                                            |
| Transações                     | A referência descreve ID, data, valor, moeda, tipo, status, `paymentData`, `creditCardMetadata`, `operationType` e identificador do provedor quando disponível. Alguns campos de enriquecimento, como categoria, dependem de plano ou cobertura.                                                                 |
| Cartões e faturas              | `creditData` inclui limites e datas quando informados. Faturas trazem `dueDate`, `billClosingDate`, `totalAmount` e `payments`; `creditCardMetadata` pode trazer `billId` e dados de parcelas.                                                                                                                   |
| Investimentos                  | Posições podem trazer tipo, subtipo, emissor, instituição quando informada, saldo, valor aplicado, vencimento, taxa e indexador. No Open Finance, campos de rentabilidade realizada como `amountProfit` e `annualRate` podem ser nulos. Taxa contratada e rentabilidade realizada representam medidas distintas. |
| Movimentações de investimentos | A referência v2 descreve `type`, `movementType`, `date` e valores brutos ou líquidos quando disponíveis.                                                                                                                                                                                                         |

[Conexão](https://docs.pluggy.ai/en/reference/items/items-retrieve) · [Recursos](https://docs.pluggy.ai/en/reference/items/items-resources) · [Contas](https://docs.pluggy.ai/en/docs/products/accounts) · [Transações](https://docs.pluggy.ai/en/docs/products/transactions) · [Faturas](https://v2.docs.pluggy.ai/en/reference/bill/bills-list) · [Investimentos](https://docs.pluggy.ai/en/docs/products/investments) · [Movimentações](https://docs.pluggy.ai/en/docs/products/investment-transactions)

## Exercitado com fixtures

- Conta corrente, conta de pagamento simulada como `BANK/CHECKING_ACCOUNT` e cartão `CREDIT/CREDIT_CARD`, com saldo positivo e saldo efetivamente zero. A conta de pagamento é um cenário sintético com o subtipo documentado da conta, sem introduzir um valor novo no enum.
- Salário, despesa comum e duas pontas de transferência interna. No cartão há compra parcelada, pagamento de fatura e estorno. A fixture vincula os lançamentos à fatura pelo `billId`.
- Entrada bancária positiva e saída bancária negativa, confrontadas com `type`. No cartão, a convenção documentada é compra positiva e pagamento ou crédito negativo. O diagnóstico compara os sinais em cada amostra sem reclassificar lançamentos.
- Posição de CDB, aplicação e resgate, com taxa contratada e rentabilidade ausente ou nula.
- Autorização expirada, recurso de consentimento indisponível, erro de acesso ao recurso de investimentos, coleção vazia e campos nulos ou ausentes.
- Autenticação simulada, paginação por cursor e numérica em testes, limites da amostra, recorte de datas e omissão de identificadores e valores na saída.

## Observação de conexões reais

Nenhuma conexão real foi consultada nesta fase. Os perfis de instituição, volumes, campos observados e intervalos históricos estão pendentes de validação pelo usuário em seu próprio ambiente. O diagnóstico aceita somente os Item IDs configurados pelo usuário.

## Perguntas para a validação real

- Quais endpoints v2, faturas e recursos de consentimento respondem para cada item pessoal? Que cobertura é declarada e quais datas de atualização são retornadas?
- Qual é o intervalo efetivamente observado por conta, cartão e investimento? Houve truncamento da amostra, instituições sem registros ou campos indisponíveis?
- Qual é a convenção de sinais por tipo observado e há exceções? Os campos de data de compra, fechamento, lançamento e liquidação chegam para cada conector?
- A compra e o pagamento carregam `billId`, `operationType` e outros vínculos estáveis? Estornos parciais têm referência útil à compra original?
- A contraparte, o identificador transacional do provedor e a referência de pagamento são suficientes para candidatos a transferências internas sem depender exclusivamente de descrição?
- O histórico de investimento cobre aplicação e resgate, e quais campos separam valor aplicado, resgate, taxas e remuneração? Quais IDs mudam após nova autorização?

Use somente resultados sanitizados ao atualizar esta página. A janela da amostra não determina o histórico completo do fornecedor.

## Implicações para regras futuras

A associação de compras, pagamentos, estornos e transferências exige vínculos sustentados por dados observados. Preserve a identidade das categorias manuais separadamente das categorias do fornecedor. Trate posições, passivos e movimentos de capital em registros distintos para o patrimônio. A futura persistência definirá escala e precisão fixa por campo antes de fazer cálculos. Os números JSON do cliente nesta fase servem para validação do contrato e contagem de sinais e não são persistidos. [Regras financeiras](../FINANCIAL_RULES.md)
