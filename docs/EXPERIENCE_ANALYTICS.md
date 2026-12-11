# Análises da experiência financeira

Receitas (`/app/receitas`), Despesas (`/app/despesas`), Insights (`/app/insights`) e Saúde financeira (`/app/saude`) usam leituras autorizadas pelo UUID do titular. Os cálculos ocorrem no servidor com aritmética decimal e consideram BRL, data civil de São Paulo e o fluxo classificado canônico. A privacidade mantém os valores fora dos gráficos, dos elementos acessíveis e dos dados enviados aos componentes interativos. [Regras financeiras](FINANCIAL_RULES.md)

## Períodos e fluxo

- O período padrão acompanha a preferência do titular. Personalizações aceitam datas passadas ou presentes e até 366 dias corridos.
- A comparação de mês corrente usa os mesmos dias do mês anterior. Se o mês anterior for menor, ambos os recortes da comparação terminam no último número de dia comum. O total exibido continua incluindo o período inteiro até a data selecionada. Trimestres, doze meses e datas personalizadas usam o intervalo imediatamente anterior com o mesmo número de dias, identificado na tela.
- A média diária divide o total líquido observado pelos dias corridos do período. Linhas mantêm lacunas internas sem observação. Barras exibem os períodos com ao menos um valor observado e permitem navegar entre eles. Um total observado de zero, por exemplo após um estorno integral, continua zero.
- A recorrência exige três ocorrências positivas da mesma origem normalizada, no mesmo sentido e conta, em três meses distintos. Cada intervalo precisa ter entre 23 e 37 dias, os valores devem ficar a até 20% da mediana e a ocorrência mais recente precisa estar nos últimos 46 dias da referência. Registros com evidência de parcelamento ficam fora desse detector. A mediana serve de referência mensal.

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

O indicador usa os três meses civis fechados imediatamente anteriores. Médias parciais incluem apenas meses com receitas e despesas elegíveis observadas. A pontuação exige esses três meses, sincronização disponível até o fechamento do último, ausência de lançamentos pendentes, sem moeda ou sem classificação na janela, saldos bancários elegíveis das contas observadas e uma estimativa de obrigações dos próximos 30 dias confirmada pelo titular. Essa estimativa vale a partir do dia da confirmação por sete dias. Um zero confirmado representa ausência de obrigações informada pelo titular. O subtotal de obrigações registradas continua disponível separadamente.

Liquidez usa saldos bancários em BRL disponíveis, com observação de até sete dias no catálogo atual e exclusão de posições de investimento confirmada. A reserva estimada usa o saldo disponível positivo sobre a média mensal líquida de compras essenciais. Entram as categorias reconhecidas de moradia, contas da casa, supermercado, saúde, farmácia e transporte público. O padrão da meta é de três meses e o titular pode ajustar de um a doze. Faturas originais e limites de crédito seguem fora da base de obrigações confirmadas.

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
