# Product Experience 2.0

## Auditoria

| Área                   | Achado                                                                          | Alteração                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Navegação              | O menu mostrava destinos planejados junto de módulos disponíveis                | Grupos por tarefa, menu recolhível e destinos complementares no celular                      |
| Visão geral            | O período usava comparações de duração desigual, com acesso repetido ao extrato | Comparações por dias equivalentes e links para análises dedicadas                            |
| Gráficos               | O valor exato exigia consultar tabelas ou elementos estáticos                   | Séries interativas, foco, toque, tooltips em reais e dados em tabela complementar            |
| Movimentações          | Revisão, classificação e categoria competiam com campos de filtro               | Filtros rápidos e avançados, análise lateral e edição de categoria, seleção e regras em lote |
| Categorias             | A lista era plana e focada na manutenção                                        | Hierarquia, ícones, cores, totais, evolução e regras associadas                              |
| Contas e investimentos | A série conjunta só aparecia com cobertura completa dos dois recursos           | Séries independentes por recurso, recortes por instituição e ponto inicial por ativo         |
| Cartões e faturas      | Previsões, compromissos e compras usavam a mesma hierarquia visual              | Destaque para fatura informada, valores e datas de referência                                |
| Configurações          | Tema apenas no navegador e ocultação limitada ao dashboard                      | Preferências por proprietário e apresentação protegida nas rotas financeiras                 |
| Sincronização          | O estado da atualização dependia de uma mensagem textual                        | Painel de atualização com progresso e retomada quando aplicável                              |

## Cobertura da observação

As observações individuais válidas podem servir como ponto inicial. Checkpoints atuais não certificam retroativamente snapshots gravados antes da certificação de catálogos. Os recortes agregados exigem catálogos completos dos recursos correspondentes e comparação com a mesma composição. A Visão geral também oferece um gráfico acumulado de receitas e despesas líquidas. O gráfico usa somente movimentações classificadas e representa o fluxo do período.

## Evidência da classificação

O motor trabalha com os campos recebidos da fonte e preserva as decisões manuais. Quando o estabelecimento estruturado estiver ausente, considera categoria de origem, operação e sinais explícitos na descrição. PIX genéricos ficam pendentes. [Dados de transações da Pluggy](https://v2.docs.pluggy.ai/pt/docs/products/transactions) · [Categorias da Pluggy](https://v2.docs.pluggy.ai/pt/docs/products/transaction-categorization)

## Preferências

O espaço privado guarda tema, densidade, período inicial, privacidade, sidebar, ordem e visibilidade das seções, preferências de insights e meta de reserva por proprietário. O indicador de saúde usa a confirmação opcional de obrigações dos próximos 30 dias somente durante os sete dias seguintes à confirmação, incluindo o próprio dia. Os insights dispensados podem ser restaurados.

A metodologia das comparações, a lista de insights, as condições de cobertura e o cálculo da nota estão documentados junto das regras de análise. [Metodologia de análise](EXPERIENCE_ANALYTICS.md)

## Product Experience 2.1

A etapa 2.1 concentra-se no refinamento visual, consistência global e fluidez das interações sem alterar o motor financeiro nem introduzir novos módulos:

- **Saúde financeira em destaque na home**: widget independente (`health`) posicionado logo após o patrimônio por padrão, com personagem SVG minimalista animado, classificação qualitativa, explicação contextual, indicadores de apoio e acesso à análise completa, inclusive em estado parcial. Usuários existentes recebem o widget automaticamente sem perder sua personalização; escolhas posteriores de ocultação ou reordenação são preservadas.
- **Barra lateral e barra superior**: controle de recolhimento movido para o topo junto à marca, transições reversíveis sem deslocamento horizontal de ícones nem quebra de rótulos, e seletor rápido de tema (`Claro`, `Escuro`, `Sistema`) na barra superior sincronizado com Configurações e entre dispositivos.
- **Padronização e movimento**: tokens globais de duração/curva, `PeriodToolbar` e `SegmentedControl` unificados com indicador animado, `AnimatedNumber` interrompível em `pt-BR` com proteção integral de privacidade e transições suaves nas abas de Insights.

## Product Experience 2.2

A etapa 2.2 aprofunda a composição visual, a experiência mobile-first e a resolução contextual de cobertura financeira:

- **Dashboard em Bento Grid (`src/lib/bento.ts`)**: Patrimônio líquido e Saúde financeira lado a lado no topo em desktop com alturas harmonizadas, adaptação automática a ocultação/reordenação de widgets e subgrid equilibrado para vencimentos, atenção e conexões.
- **Estimativa patrimonial acionável (`WealthEstimationDialog`)**: quando saldos bancários e investimentos coexistirem na mesma conexão sem tratamento confirmado (`balanceInvestmentTreatment`), o card de patrimônio oferece o botão `Configurar estimativa` com valores separados, explicação do risco de dupla contagem e suporte a inclusão parcial.
- **Saúde financeira mobile e análise parcial**: personagem SVG corrigido para WebKit (`useId` para gradientes únicos e animação em camada HTML GPU), cobertura explícita (`X de 6 indicadores`), priorização de indicadores já calculados e links diretos para resolver cada pendência.
- **Ilha de navegação flutuante mobile sem flickers**: cinco áreas rigorosamente iguais (`grid-cols-5`), superfície translúcida estilo iOS com `safe-area-inset-bottom`, indicador deslizante otimista, bottom sheet refinado para `Mais` e estabilidade contínua durante trocas de rota.

## Smart Experience 3.0

A etapa 3.0 amadurece a autonomia financeira, corrige distorções estruturais de classificação/estimativa e simplifica as principais telas diárias:

- **Classificação automática e paridade de pendências**: reconhecimento robusto de variações de pagamento de fatura (inclusive literal `Pagamento de fatura`), testes negativos para evitar falsos positivos em recebimentos bancários genéricos e links de pendências da Saúde financeira apontando para `/app/transacoes` com a mesma janela histórica (`from`/`to`) e predicado exato (`attention=health`).
- **Estimativas coerentes e previsão de 30 dias**: janela histórica unificada (3 ou 6 meses), separação entre média observada e gasto mensal habitual, auditoria de lacunas de cobertura de cartão com estimativa complementar sem dupla contagem, previsão de gastos dos próximos 30 dias combinando compromissos + gastos variáveis cotidianos com backtest retrospectivo e reserva com guarda de 30% sobre despesas essenciais + confirmação opcional de liquidez por investimento (`Investment.liquidityCondition`).
- **Saúde financeira e Patrimônio refinados**: widget da home simplificado (2 indicadores principais, sinalização clara quando a faixa atravessa classificações qualitativas e correção da barra de cobertura), página `/app/saude` reestruturada em 5 seções naturais com metodologia técnica recolhível, e card de patrimônio preenchido com composição por instituição (`InstitutionBadge`).
- **Renomeação amigável, conexão de instituições e Configurações iOS**: suporte a nome amigável persistente em cartões e contas (`Account.displayName`) preservando o nome original da Pluggy nas sincronizações, botão e modal `Conectar instituição` em `/app/contas` apontando com segurança para o portal Meu Pluggy sem expor segredos nem enfraquecer a lista autorizada do servidor, configurações reorganizadas em 8 grupos estilo iOS com prévia visual do Bento Grid e vidro translúcido refinado no mobile.
