# Nance AI — Assistente Financeiro Integrado

Documentação técnica e de produto do **Nance AI** introduzido na **Fase 10**, utilizando o catálogo gratuito da **NVIDIA NIM** em arquitetura desacoplada, estritamente somente leitura e com privacidade no servidor.

## 1. Provedor e modelo (NVIDIA NIM gratuito)

- **Provedor padrão**: NVIDIA NIM (`https://integrate.api.nvidia.com/v1`, API compatível com OpenAI `/v1/chat/completions` com suporte nativo a _tool calling_ e _streaming_ SSE).
- **Modelo padrão validado**: `meta/llama-3.3-70b-instruct` (excelente fluência em português do Brasil, chamadas estruturadas de ferramentas confiáveis e disponível no catálogo gratuito da NVIDIA).
- **Desacoplamento por variáveis de ambiente (`src/server/ai/nance-provider.mts`)**:
  - `NANCE_AI_PROVIDER=nvidia` (padrão `nvidia`; permite trocar para outro provedor OpenAI-compatible sem refatorar o produto)
  - `NANCE_AI_MODEL=meta/llama-3.3-70b-instruct` (padrão validado; substituível por qualquer modelo compatível)
  - `NVIDIA_API_KEY` (obrigatória no servidor; fallback `NANCE_AI_API_KEY`; nunca exposta ao navegador nem registrada em logs)
  - `NANCE_AI_BASE_URL` (opcional; padrão `https://integrate.api.nvidia.com/v1`, exige `https://`)

## 2. Ferramentas internas somente leitura (`src/server/ai/nance-tools.mts`)

O modelo nunca recebe o banco de dados bruto. Ele consulta sob demanda 12 ferramentas server-side isoladas pelo UUID autenticado (`userId`):

1. `get_period_summary` — receitas, despesas líquidas, resultado e série mensal (`month`, `quarter`, `year`)
2. `search_transactions` — busca filtrada (máximo 15 itens sanitizados)
3. `get_categories_breakdown` — principais categorias e participação
4. `get_budgets_status` — orçamento mensal geral e por categoria, ritmo e projeção
5. `get_goals_progress` — metas ativas, progresso, aportes e prazos
6. `get_subscriptions_summary` — assinaturas digitais, recorrências, parcelas e aumentos de preço
7. `get_accounts_and_wealth` — saldos observados, instituições e estimativa patrimonial
8. `get_cards_and_bills` — cartões, faturas próximas, pagamentos e parcelamentos
9. `get_investments_summary` — carteira por classe e faixas de liquidez
10. `get_financial_health` — pontuação/faixa, 6 indicadores, cobertura, gasto habitual e previsão de 30 dias
11. `get_monthly_planning` — renda, compromissos, orçamento, projeção realista e margem
12. `run_financial_simulation` — executa as 5 simulações determinísticas em `src/domain/finance/simulations.mts`

## 3. Simulações financeiras determinísticas (`src/domain/finance/simulations.mts`)

Todas as simulações utilizam `decimal.js` sobre os dados reais do motor financeiro e diferenciam explicitamente **dado observado**, **projeção** e **suposições**:

- `large_purchase`: impacto de compra à vista ou parcelada sobre liquidez imediata, meses de reserva e margem mensal.
- `recurring_expense`: impacto de novo gasto recorrente sobre poupança e peso de fixos.
- `goal_contribution`: prazo estimado para atingir uma meta com aporte mensal (sem inventar rentabilidade e tratando horizontes > 600 meses).
- `subscription_cut`: economia mensal e anual ao revisar assinaturas selecionadas (sem cancelar nada automaticamente).
- `category_reduction`: efeito de reduzir gastos de uma categoria em percentual ou valor fixo.

## 4. Privacidade, segurança e custos

- **Modo somente leitura absoluto**: o Nance nunca altera transações, classificações, regras, orçamentos, metas, sincronizações ou notificações.
- **Ocultação de valores no servidor**: quando `experiencePreference.hidden = true`, todos os valores monetários são redigidos como `[valor oculto]` antes de saírem do servidor para a NVIDIA.
- **Isolamento e histórico enxuto**: `NanceConversation` e `NanceMessage` são isolados por `@@unique([userId, id])`; cada turno envia no máximo as últimas 10 mensagens, até 4 rodadas de ferramentas, 1.200 caracteres de entrada e 1.024 tokens de resposta.
- **Rate limiting persistente**: máximo de **20 perguntas a cada 15 minutos** por proprietário no PostgreSQL (sobrevive a cold starts serverless).
- **Consumo estimado na infraestrutura gratuita**:
  - **Execução estritamente sob demanda**: zero polling, zero jobs permanentes e zero aquecimento artificial do banco.
  - **NVIDIA NIM (gratuito)**: 1 a 2 chamadas por pergunta (~1.500–3.500 tokens de entrada + ~300–700 tokens de saída), com timeout de 25 s e fallback elegante em `429`/`5xx`.
  - **Vercel Hobby**: 1 invocação streaming de 3–12 s por pergunta (`maxDuration = 60`).
  - **Neon PostgreSQL**: 3–8 consultas enxutas por pergunta, apenas durante uso ativo.
