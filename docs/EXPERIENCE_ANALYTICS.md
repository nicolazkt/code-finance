# Análises da experiência financeira

Receitas (`/app/receitas`), Despesas (`/app/despesas`), Insights (`/app/insights`) e Saúde financeira (`/app/saude`) usam leituras autorizadas pelo UUID do titular. Os cálculos ocorrem no servidor com aritmética decimal e consideram BRL, data civil de São Paulo e o fluxo classificado canônico. A privacidade mantém os valores fora dos gráficos, dos elementos acessíveis e dos dados enviados aos componentes interativos. [Regras financeiras](FINANCIAL_RULES.md)

## Períodos e fluxo

- O período padrão acompanha a preferência do titular. Personalizações aceitam datas passadas ou presentes e até 366 dias corridos.
- A comparação de mês corrente usa os mesmos dias do mês anterior. Se o mês anterior for menor, ambos os recortes da comparação terminam no último número de dia comum. O total exibido continua incluindo o período inteiro até a data selecionada. Trimestres, doze meses e datas personalizadas usam o intervalo imediatamente anterior com o mesmo número de dias, identificado na tela.
- A média diária divide o total líquido observado pelos dias corridos do período. Linhas mantêm lacunas internas sem observação. Barras exibem os períodos com ao menos um valor observado e permitem navegar entre eles. Um total observado de zero, por exemplo após um estorno integral, continua zero.
- A recorrência exige três ocorrências positivas da mesma origem normalizada, no mesmo sentido e conta, em três meses distintos. Cada intervalo precisa ter entre 22 e 38 dias, os valores devem ficar a até 25% da mediana e a ocorrência mais recente precisa estar nos últimos 46 dias da referência. Registros com evidência de parcelamento (`totalInstallments > 1`) ficam estritamente fora desse detector para não confundir parcelas temporárias com assinaturas permanentes. A mediana serve de referência mensal.

## Insights

As observações recalculam a cada consulta. Insights de comparação exigem uma janela concluída de sincronização nas contas do catálogo atual, receitas ou despesas elegíveis observadas conforme o indicador e ausência de evidência incompleta nas duas janelas, inclusive estornos sem vínculo válido. Esse controle confirma o ponto até o qual a sincronização avançou. O início efetivo do histórico depende dos dados disponíveis em cada instituição.

| Observação                        | Evidência mínima                                                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Despesas subiram ou diminuíram    | Variação de pelo menos 10% e R$ 50 frente ao intervalo equivalente                                                                                                 |
| Categoria cresceu                 | Maior aumento absoluto entre categorias com pelo menos R$ 75 e 20% de alta                                                                                         |
| Mudança na margem de poupança     | Diferença de pelo menos cinco pontos percentuais da parcela da renda que restou                                                                                    |
| Despesa acima do habitual         | Pelo menos o dobro da mediana de cinco ou mais despesas anteriores da mesma categoria e diferença de pelo menos R$ 80                                              |
| Recorrência e possível assinatura | Padrão mensal detectado. O rótulo de assinatura exige categoria compatível                                                                                         |
| Mudança no uso do cartão          | Diferença de pelo menos 20 pontos percentuais na participação do crédito nas compras. A parcela sem meio identificado pode atingir até 10% por período             |
| Próximos vencimentos              | Faturas originais e obrigações registradas para os próximos 14 dias. A fatura informa vencimento e total original                                                  |
| Comprometimento da renda          | Total conhecido para os próximos 30 dias igual ou superior a 30% da renda média mensal observada                                                                   |
| Evolução da reserva estimada      | Dois saldos bancários recentes e comparáveis, com ao menos 28 dias entre observações. Variação de pelo menos meio mês ao manter a mesma média de despesa essencial |
| Carteira concentrada              | Uma classe representa pelo menos 65% de duas ou mais posições recentes do catálogo atual em BRL                                                                    |
| Qualidade da conexão              | A fonte precisa de atenção ou a data de atualização conhecida ultrapassa sete dias                                                                                 |

Dispensas são persistidas por proprietário, usando um identificador derivado da ocorrência. Em Configurações, o titular escolhe quais tipos exibir. A tela de Insights também permite examinar outro tipo e restaurar observações dispensadas.

## Saúde financeira

A metodologia separa explicitamente a **situação financeira** (pontuação) da **qualidade dos dados** (cobertura), utilizando três estados distintos:

1. **Dados insuficientes**: menos de 2 meses civis fechados, cobertura monetária inferior a 70%, menos de 55% dos pesos calculáveis ou menos de 3 indicadores disponíveis. Os indicadores já calculáveis continuam visíveis sem atribuição de nota. A cobertura monetária é calculada exclusivamente sobre o fluxo econômico e lançamentos ambíguos (`EXPENSE`, `INCOME`, `REVERSAL`, `UNCLASSIFIED`), excluindo transferências internas, pagamentos de fatura, aplicações e resgates para que grandes movimentações de capital não inflem artificialmente a cobertura.
2. **Avaliação estimada**: a partir de 2 meses fechados, cobertura monetária ≥ 70%, pesos cobertos ≥ 55% e ao menos 3 indicadores calculáveis. A pontuação exibida corresponde exclusivamente à média ponderada dos componentes conhecidos (sem atribuir notas presumidas arbitrárias a indicadores indisponíveis). A **faixa possível (`min`–`max`)** é derivada algebricamente: o limite inferior avalia os pesos faltantes em 0 somando saídas a esclarecer às despesas; o limite superior avalia os pesos faltantes em 100 somando entradas a esclarecer à renda e descontando gastos provisórios de PIX das despesas. Uma avaliação estimada é sempre identificada como tal e nunca apresentada como equivalente à consolidada.
3. **Avaliação consolidada**: 3 ou mais meses civis fechados, cobertura completa da janela, ausência de peso material de gastos provisórios (> 5% das despesas) e todos os 6 indicadores calculados.

### Estimativa automática de despesas, previsão de 30 dias e reserva

O motor seleciona uma **única janela coerente** de meses civis fechados e comparáveis (6 meses quando há ao menos 4 meses comparáveis no período; 3 meses caso contrário) para todos os indicadores — renda, despesas, essenciais, economia, recorrências, cobertura econômica e saúde financeira — evitando misturas silenciosas entre recortes distintos.

- **Média real vs. gasto mensal habitual**: a média observada das despesas líquidas é exibida separadamente da referência de mês habitual (que adota a mediana quando há 3 ou mais meses e divergência superior a 25% por evento extraordinário), garantindo que a mediana nunca oculte gastos reais nem infle artificialmente a capacidade de poupança.
- **Auditoria de cobertura de cartão por ciclo**: compara os pagamentos de fatura da janela com as compras de cartão alinhadas ao ciclo anterior e à janela atual, diferenciando cartões sem transações importadas (`untracked-cards`) de possíveis lacunas de ciclo (`possible-cycle-gap`) sem afirmar despesa adicional comprovada nem duplicar compras e faturas.
- **Três conceitos separados para os próximos 30 dias**: (1) **Gasto mensal habitual** (referência histórica de despesas fixas e variáveis), (2) **Compromissos financeiros** (obrigações confirmadas, saldo remanescente de faturas, parcelas futuras conhecidas e contas recorrentes sem duplicar itens já cobertos em fatura) e (3) **Previsão dos próximos 30 dias**, diferenciando **previsão de desembolsos** (compromissos + gastos variáveis diretos em conta quando há fatura ou total manual ativo, evitando duplicar faturas com novas compras no cartão) de **previsão de consumo** (recorrentes + parcelas conhecidas + gastos variáveis em conta e cartão). A validação retrospectiva é identificada explicitamente como **modelo simplificado de referência** (55% mês anterior + 45% média histórica de despesas fechadas).
- **Paridade de links de pendências**: todo link de esclarecimento na Visão geral ou em Saúde financeira navega para `/app/transacoes` com a mesma janela histórica (`from` e `to`) e o filtro contextual (`attention=health`, `health-all`, `unlinked-refunds` ou `provisional`), utilizando `resolveCashFlow` e exatamente os mesmos predicados do cálculo da cobertura econômica (incluindo exclusões, vínculos de transferência e estornos não reconciliados).

A reserva de liquidez diferencia os níveis de liquidez e evita subestimar o denominador quando a cobertura de categorias essenciais é baixa:

- **Denominador da reserva**: usa a média mensal de despesas essenciais quando essas representam pelo menos 30% do gasto habitual; abaixo de 30%, adota automaticamente o **gasto mensal habitual** como denominador e informa o motivo, evitando reservas artificialmente elevadas sobre frações pequenas de gastos essenciais.
- **Liquidez imediata (usada na pontuação da reserva)**: saldos bancários recentes (≤ 7 dias) em BRL com sobreposição excluída (`EXCLUDES`), somados apenas a investimentos cuja liquidez diária/imediata foi **confirmada pelo titular** (`liquidityCondition = IMMEDIATE`), respeitando o teto de `amountWithdrawal` quando informado positivamente (e usando o saldo apenas quando `amountWithdrawal` estiver ausente).
- **Potencialmente resgatável (exibido separadamente com reserva complementar)**: investimentos ativos e recentes em BRL sem sobreposição com saldos bancários que possuem `liquidityCondition = REDEEMABLE` ou `amountWithdrawal > 0` ainda sem confirmação manual — uma data de vencimento futura (`dueDate`) em um CDB não comprova isoladamente bloqueio de liquidez, mas também não presume liquidez imediata D+0.
- **Saque informado igual a zero**: quando a instituição informa explicitamente `amountWithdrawal = 0`, o valor nunca é substituído pelo saldo total, mesmo que a liquidez contratual tenha sido marcada como imediata ou resgatável; a posição permanece separada fora da liquidez disponível.
- **Liquidez desconhecida**: posições ativas em BRL sem confirmação manual e sem `amountWithdrawal` recente, além da parcela do saldo acima de um `amountWithdrawal` parcial.
- **Recursos bloqueados**: posições com `liquidityCondition = LOCKED` ou estado `PENDING`.

### Previsão automática de obrigações e ajustes opcionais

A saúde financeira funciona de forma totalmente autônoma a partir da previsão automática dos próximos 30 dias, mantendo **Ajustes da previsão financeira** (em `/app/saude` e `/app/configuracoes`) como **substituição manual opcional do total de compromissos** por até 30 dias — unificada entre Saúde financeira, Compromissos e Previsão de desembolsos, preservando a semântica dos valores manuais existentes sem convertê-los silenciosamente em complementos aditivos:

- **Obrigações confirmadas**: compromissos pontuais com vencimento na janela e saldo disponível em BRL. Empréstimos cujo registro representa saldo total devedor (sem parcela de 30 dias separada) permanecem fora da soma mensal e aparecem em separado como informação não confirmada.
- **Obrigações estimadas**: saldo remanescente de faturas a vencer quando há pagamentos registrados permitindo estimar a diferença.
- **Despesas recorrentes projetadas**: despesas bancárias recorrentes detectadas na janela (excluindo recorrências de cartão quando já cobertas por fatura, evitando dupla contagem).
- **Informações não confirmadas e ausência de registros**: faturas a vencer sem evidência de quitação parcial são listadas separadamente com seu total original, sem assumir automaticamente o total original como dívida em aberto. A ausência de registros de obrigações jamais é interpretada como zero confirmado.

Complementos manuais registrados há mais de 30 dias são sinalizados como desatualizados sem interromper nem substituir a previsão automática. Movimentações ambíguas e provisórias permanecem visíveis nos grupos **Saídas a esclarecer**, **Entradas a esclarecer**, **Reembolsos sem vínculo** e **Gastos provisórios**. Quando a faixa `min`–`max` de uma avaliação estimada atravessa classificações qualitativas diferentes, a interface sinaliza explicitamente a incerteza da faixa (`scoreBandCrossesTier`).

O resultado é a média ponderada das notas abaixo, arredondada para um inteiro. Cada nota individual é limitada a 0–100. Os indicadores parciais preservam o estado indisponível e são exibidos mesmo sem pontuação. A interface mostra o referencial e os dados utilizados.

| Componente           | Peso | Nota antes dos limites                                                                                    |
| -------------------- | ---- | --------------------------------------------------------------------------------------------------------- |
| Poupança             | 25%  | Cinco vezes o percentual da renda média que restou após as despesas líquidas                              |
| Equilíbrio do fluxo  | 15%  | `2,5 × (120 − despesa líquida como percentual da renda)`                                                  |
| Reserva estimada     | 30%  | `100 × meses de reserva estimados ÷ meta de meses`                                                        |
| Comprometimento      | 15%  | Cem menos dois pontos por ponto percentual da renda comprometido acima de 30%                             |
| Despesas recorrentes | 10%  | Cem menos dois pontos por ponto percentual da renda comprometido acima de 25% por recorrências detectadas |
| Liquidez             | 5%   | Cem para saldo conhecido positivo. Zero para saldo conhecido igual ou inferior a zero                     |

As faixas são Atenção (0–44), Em construção (45–69), Equilibrada (70–84) e Sólida (85–100). A leitura serve para acompanhamento pessoal. O indicador mantém uma fotografia da janela atual e os limites dos registros usados na análise.

## Insights do Nance para planejamento (Fase 08)

O motor local de insights (`buildPlanningInsights` em `src/domain/finance/planning.mts`) integra Orçamentos e Metas à central de Inteligência financeira de forma 100% determinística:

- Alerta quando uma categoria ultrapassa ou se aproxima do limite do orçamento (≥ 85%) ou quando o ritmo do mês projeta excesso material.
- Alerta quando o orçamento mensal geral projeta encerramento acima do teto definido.
- Sinaliza sobreposição de alocações entre metas ativas vinculadas à mesma conta ou investimento.
- Sinaliza quando o aporte mensal necessário para o prazo de uma meta supera a capacidade média de poupança observada.
- Reconhece metas ativas evoluindo dentro do ritmo planejado.

## Assinaturas e eventos de notificação do Nance (Fase 09)

- **Insights de assinaturas (`buildSubscriptionInsights` em `src/domain/finance/subscriptions.mts`)**: detectam alterações de preço, novas recorrências, possíveis cobranças repetidas em intervalo curto (sem jamais rotular como fraude), mudança de cartão/conta e alta concentração recorrente, separando médias mensalizadas de assinaturas anuais dos desembolsos efetivos de caixa e sinalizando cobranças já incluídas em faturas de cartão para evitar dupla contagem.
- **Eventos de notificação (`evaluateFinancialEvents` em `src/domain/finance/notifications.mts`)**: geram acontecimentos persistentes com chave de deduplicação estável (`dedupeKey`) por entidade e janela temporal, cobrindo assinaturas, faturas, orçamentos, metas, sincronização e variações materiais, sem duplicar diariamente a mesma condição inalterada.
