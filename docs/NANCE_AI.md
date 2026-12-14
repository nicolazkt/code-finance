# Nance AI — Assistente Financeiro Integrado

Documentação técnica, de privacidade e de produto do **Nance AI** introduzido na **Fase 10**, com arquitetura desacoplada, estritamente somente leitura, cota atômica persistente e guarda server-side de conformidade.

## 1. Provedor, restrições dos Termos da NVIDIA e guarda de ambiente

- **Restrição obrigatória (NVIDIA API Trial Terms of Service)**:
  - As cláusulas **1.2** e **4.3** dos _NVIDIA API Trial Terms of Service_ restringem o uso do catálogo gratuito NVIDIA NIM (`https://integrate.api.nvidia.com/v1`) a avaliação/desenvolvimento, proibindo uso em produção e o envio de informações pessoais e financeiras reais sem contrato comercial específico.
  - Por esse motivo, os provedores `nvidia` e `nvidia-trial` são marcados como **experimentais** (`experimental: true`) e destinados **exclusivamente a desenvolvimento e testes com dados sintéticos**.
  - **Guarda server-side por allowlist explícita (`PRODUCTION_AUTHORIZED_PROVIDERS` / `assertNanceProviderAllowedForEnvironment`)**: sempre que o banco conectado for `personal`, apenas provedores explicitamente incluídos na allowlist de produção (atualmente vazia) e não experimentais podem ser executados; qualquer outro provedor recebe HTTP `403` (`provider_restricted`) e a interface exibe um estado de indisponibilidade elegante sem detalhes técnicos excessivos.
- **Arquitetura desacoplada (`src/server/ai/nance-provider.mts`)**:
  - `NANCE_AI_PROVIDER`: padrão `nvidia` (experimental). Permite plugar futuramente um provedor compatível com OpenAI `/v1/chat/completions` cujos termos autorizem dados financeiros em produção.
  - `NANCE_AI_MODEL`: padrão `meta/llama-3.3-70b-instruct`.
  - `NVIDIA_API_KEY` / `NANCE_AI_API_KEY`: segredo exclusivamente server-side (nunca exposto ao navegador nem a logs).
  - `NANCE_AI_BASE_URL` e `NANCE_AI_ALLOWED_HOSTS`: validação estrita HTTPS, bloqueio de credenciais em URL/IPs privados/localhost e allowlist de hosts (`integrate.api.nvidia.com` para `nvidia`; hosts explícitos em `NANCE_AI_ALLOWED_HOSTS` para provedores futuros), impedindo exfiltração da chave de API.
  - `NANCE_AI_DAILY_CALL_BUDGET`: orçamento diário conservador de chamadas ao provedor por proprietário (padrão `40`, faixa `1`–`500`).

## 2. Ferramentas internas somente leitura (`src/server/ai/nance-tools.mts`)

O modelo nunca recebe o banco bruto nem executa SQL arbitrário ou escrita. Ele consulta sob demanda 12 ferramentas server-side isoladas por `userId`, validadas por schemas Zod estritos e memoizadas no turno (`NanceTurnCache`):

1. `get_period_summary` — receitas, despesas líquidas, resultado e série mensal (`month`, `quarter`, `year`)
2. `search_transactions` — busca filtrada (máximo 15 itens sanitizados, com marcação explícita de dados não confiáveis)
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

### Proteções de confiabilidade nas ferramentas

- **Correspondência 1:1 de `tool_calls`**: limites de no máximo **3 rodadas**, **3 ferramentas por rodada** e **6 ferramentas no total** por turno; toda `tool_call` aceita recebe exatamente uma resposta `role: "tool"`.
- **Serialização JSON segura (`serializeToolResultSafely`)**: compactação estrutural dentro de `5.500` bytes garantindo JSON sempre válido (sem nunca cortar strings JSON ao meio).
- **Defesa contra prompt injection e fabricação de dados**: descrições de transações/assinaturas são sinalizadas como dados não confiáveis; falhas de ferramenta retornam `{ ok: false, error }` estruturado e o prompt proíbe estimar ou inventar números.
- **Zero chamada redundante ao modelo**: quando `completeWithTools` já devolve a resposta final fundamentada (`toolCalls.length === 0`), ela é emitida diretamente sem disparar uma chamada adicional de streaming.

## 3. Simulações financeiras determinísticas (`src/domain/finance/simulations.mts`)

Todas as 5 simulações usam `decimal.js` sobre o motor financeiro real e diferenciam **dado observado**, **projeção** e **suposições**:

- `large_purchase`: impacto à vista ou parcelado na liquidez imediata, meses de reserva e margem mensal.
- `recurring_expense`: impacto de novo gasto recorrente na poupança e peso de custos fixos.
- `goal_contribution`: prazo estimado para uma meta (sem inventar rentabilidade e tratando horizontes > 600 meses).
- `subscription_cut`: economia mensal e anual ao revisar assinaturas selecionadas (sem cancelar nada automaticamente).
- `category_reduction`: efeito de reduzir gastos em uma categoria por percentual ou valor fixo.

## 4. Privacidade, histórico, cotas e cancelamento

- **Ocultação de valores ponta a ponta (`valuesHidden`)**: quando ativo, o servidor redige valores monetários como `[valor oculto]` nas ferramentas, suposições de simulação, títulos de conversas, mensagens persistidas carregadas para o cliente, histórico anterior enviado ao LLM e saída do assistente (nunca dependendo apenas do system prompt). Em modo privado, a resposta do streaming é acumulada integralmente em buffer no servidor e sanitizada por completo antes do envio ao cliente, impedindo vazamento de valores divididos entre chunks.
- **Paginação e retenção do histórico**: `readNanceConversation` carrega as 30 mensagens mais recentes em ordem cronológica com paginação por cursor (`before`, botão "Carregar mensagens anteriores"), exclusão individual ou total ("Limpar histórico") e limpeza sob demanda de conversas inativas há mais de 30 dias (sem jobs em background).
- **Cota atômica independente do histórico (`NanceUsageQuota`)**:
  - Usa trava de linha PostgreSQL (`SELECT ... FOR UPDATE`) em transação curta (nunca aberta durante chamadas HTTP ao provedor).
  - **20 perguntas a cada 15 minutos** por proprietário — não burlável pela exclusão de conversas.
  - **1 geração simultânea por proprietário** (trava com TTL de 65 s, liberada no `finally` inclusive em cancelamento/desconexão).
  - **Orçamento diário** de chamadas ao provedor (padrão 40/dia) e respeito estrito a `429` + `Retry-After` sem retentativas cegas.
- **Deadline global e cancelamento**: orçamento total de **50 s** compatível com `maxDuration = 60`, propagação de `AbortSignal` do cliente até o provedor, botão **Cancelar** no chat e sinalização transparente de respostas interrompidas.

## 5. Consumo medido no Neon e limites gratuitos

- **Zero custo ocioso**: nenhum keep-alive, nenhum polling, nenhum job de IA em background e nenhuma transação PostgreSQL aberta aguardando o provedor.
- **Medição real com dados sintéticos (`DEVELOPMENT`, LLM mockado)**:
  - Turno de 1 ferramenta (`get_accounts_and_wealth`): **23 consultas SQL** totais (incluindo trava/liberação atômica de cota e persistência), **~2,15 s** (incluindo RTT de rede Neon) e **2 chamadas ao provedor** (sem chamada final redundante).
  - Turno multi-ferramenta (`get_financial_health` + `run_financial_simulation` compartilhando `NanceTurnCache`): **18 consultas SQL** totais, **~1,92 s** e **2 chamadas ao provedor**, comprovando que o cache por turno elimina recálculos redundantes do motor de inteligência financeira.
