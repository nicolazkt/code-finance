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

### Estimativa automática de despesas e reserva

O motor analisa janelas de 3 a 6 meses civis fechados e comparáveis para estimar automaticamente despesas líquidas mensais, gastos essenciais, despesas recorrentes, gastos variáveis, capacidade de poupança e reserva em meses. Quando há 3 ou mais meses disponíveis e a média diverge mais de 25% da mediana (por exemplo, devido a um gasto extraordinário), a mediana é adotada automaticamente como referência e o motivo é exibido na interface.

A reserva de liquidez diferencia explicitamente **liquidez imediata** de **valores potencialmente resgatáveis**:

- **Liquidez imediata (usada na pontuação da reserva)**: considera somente saldos bancários recentes (≤ 7 dias) em BRL nas conexões em que o titular confirmou que o saldo bancário exclui investimentos (`EXCLUDES`).
- **Valores potencialmente resgatáveis (exibidos separadamente com reserva complementar)**: considera investimentos ativos, recentes (`positionDate` ≤ 7 dias), em BRL, sem sobreposição com saldos bancários (`EXCLUDES`), com `amountWithdrawal > 0` e **sem vencimento/carência futura** (`dueDate` ausente ou ≤ data de referência), pois `amountWithdrawal` por si só não comprova liquidez imediata D+0. Investimentos com vencimento futuro são exibidos separadamente como fora da liquidez.

### Previsão automática de obrigações (próximos 30 dias)

A saúde financeira não depende mais de confirmação semanal obrigatória para funcionar. O motor constrói uma previsão automática dos próximos 30 dias separando:

- **Obrigações confirmadas**: compromissos pontuais com vencimento na janela e saldo disponível em BRL. Empréstimos e financiamentos cujo registro representa o saldo total devedor (sem parcela de 30 dias separada) não são somados como vencimento único do mês e aparecem separadamente como informação não confirmada.
- **Obrigações estimadas**: saldo remanescente de faturas a vencer quando há pagamentos registrados permitindo estimar a diferença.
- **Despesas recorrentes projetadas**: despesas bancárias recorrentes detectadas na janela (excluindo recorrências de cartão quando já cobertas por fatura, evitando dupla contagem).
- **Informações não confirmadas e ausência de registros**: faturas a vencer sem evidência de quitação parcial são listadas separadamente com seu total original, sem assumir automaticamente o total original como dívida em aberto. A ausência de registros de obrigações jamais é interpretada como ausência comprovada (zero); sem evidência positiva nem confirmação manual explícita (inclusive de zero), o indicador permanece indisponível.

O ajuste manual em `/app/configuracoes#obrigacoes` passa a ser um complemento opcional. Valores registrados há mais de 30 dias são marcados como desatualizados sem interromper a previsão automática. Movimentações ambíguas e provisórias permanecem visíveis nos grupos **Saídas a esclarecer**, **Entradas a esclarecer**, **Reembolsos sem vínculo** e **Gastos provisórios**.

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
