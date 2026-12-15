# Nance AI — Assistente Financeiro Integrado

Documentação técnica, contratual, de privacidade e de operação do **Nance AI** (Fase 10 + Fase 10.1 — integração **GroqCloud** com `openai/gpt-oss-120b`), em arquitetura desacoplada, estritamente somente leitura, com consentimento explícito e cotas atômicas persistentes.

## 1. Análise contratual, privacidade e guarda de ambiente

### GroqCloud (candidato principal — `openai/gpt-oss-120b`)

Verificado em **14/12/2026** nas fontes oficiais da Groq (`console.groq.com/docs/legal`, `services-agreement`, `ai-policy`, `your-data`, `model/openai/gpt-oss-120b`, `rate-limits`):

- **Treinamento e retenção de dados**: o _Groq Services Agreement_ proíbe usar entradas/saídas de clientes para treinar ou fazer _fine-tuning_ de modelos sem permissão explícita. Por padrão, logs operacionais de confiabilidade/abuso podem ser retidos por até 30 dias; ao habilitar **Global Zero Data Retention (ZDR)** no Console Groq, até essa retenção de 30 dias é desativada.
  - **Limitação importante**: não existe endpoint oficial da API para comprovar programaticamente que o ZDR está ativo na conta; por isso o sistema **nunca afirma** validação automática de ZDR.
- **Política de IA (Acceptable Use Policy)**: a Groq proíbe decisões automatizadas de alto risco sem supervisão humana (incluindo finanças) e esclarece que respostas de IA generativa têm caráter **estritamente informativo**, não substituindo aconselhamento financeiro profissional.
- **Adequação ao Code Finance**: compatível para gestão financeira pessoal **informativa e analítica** dos dados do próprio titular com simulações determinísticas e modo somente leitura — **sem** recomendações profissionais de investimento, sem decisões automatizadas e sem execução de operações.
- **Ativação controlada (`PRODUCTION_AUTHORIZED_MODELS`)**: autorizado **exclusivamente** o par `("groq", "openai/gpt-oss-120b")` em [nance-provider.mts](../src/server/ai/nance-provider.mts). Qualquer outro modelo na Groq ou outro provedor (incluindo NVIDIA Trial) permanece bloqueado no ambiente `personal` (`403 provider_restricted`). O consentimento externo (`NanceUsageQuota.externalAiConsent`) permanece **desativado por padrão**, bloqueando qualquer envio até ativação explícita do titular pela interface.

### NVIDIA NIM Trial (mantido apenas para desenvolvimento sintético)

- As cláusulas **1.2** e **4.3** dos _NVIDIA API Trial Terms of Service_ proíbem uso em produção e dados pessoais/financeiros reais. Permanece marcado como `experimental: true` e restrito a `development`/`test` com dados sintéticos.

## 2. Variáveis de ambiente e segurança de endpoint

| Variável                      | Padrão                           | Escopo / Observações                                                                                                                                                 |
| ----------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NANCE_AI_PROVIDER`           | `groq`                           | `groq` (candidato principal) ou `nvidia` (apenas desenvolvimento sintético)                                                                                          |
| `NANCE_AI_MODEL`              | `openai/gpt-oss-120b`            | Modelo compatível no provedor escolhido                                                                                                                              |
| `NANCE_AI_BASE_URL`           | `https://api.groq.com/openai/v1` | Exige `https://`, bloqueia credenciais/IPs privados, usa `redirect: "error"` e allowlist de hosts (`api.groq.com` para Groq; `integrate.api.nvidia.com` para NVIDIA) |
| `GROQ_API_KEY`                | —                                | Segredo exclusivamente server-side (nunca exposto ao navegador nem a logs)                                                                                           |
| `NVIDIA_API_KEY`              | —                                | Segredo opcional somente para desenvolvimento sintético com `NANCE_AI_PROVIDER=nvidia`                                                                               |
| `NANCE_AI_DAILY_CALL_BUDGET`  | `40`                             | Limite conservador de chamadas diárias ao provedor por proprietário (1–500)                                                                                          |
| `NANCE_AI_DAILY_TOKEN_BUDGET` | `120000`                         | Orçamento diário conservador de tokens (input + output + reasoning; teto 200.000)                                                                                    |
| `NANCE_AI_MINUTE_CALL_LIMIT`  | `8`                              | Teto por minuto abaixo dos 10 RPM gratuitos                                                                                                                          |
| `NANCE_AI_MINUTE_TOKEN_LIMIT` | `7500`                           | Teto por minuto abaixo dos 8.000 TPM gratuitos                                                                                                                       |

## 3. Raciocínio adaptativo (`selectAdaptiveReasoningEffort`)

Seleção **100% local e determinística** (sem chamada extra de IA) do parâmetro `reasoning_effort` do `openai/gpt-oss-120b`, combinada com `include_reasoning: false` e `max_completion_tokens` (nunca expondo cadeia de raciocínio interna ao usuário):

- **`low`**: consultas objetivas e diretas (saldo, resumo de período único, listagem de assinaturas/contas).
- **`medium`** (padrão quando não há indicação clara): comparações, tendências, categorias, saúde financeira e planejamento mensal.
- **`high`**: simulações complexas e cenários com múltiplas variáveis (compras parceladas vs reserva, metas + aportes).

## 4. Consentimento explícito, privacidade e cotas atômicas

- **Consentimento explícito vinculado ao provedor/política (`groq:v1`) e independente de `valuesHidden`**: armazenado em `NanceUsageQuota.externalAiConsent` + `externalAiConsentProvider` (`POST /api/private/nance/consent`), configurável tanto no cartão inicial de `/app/nance` quanto na seção discreta **Nance AI e privacidade** em `/app/configuracoes`. Validado na entrada e novamente dentro da transação atômica de reserva antes de **cada** chamada externa; revogação ou troca de provedor/política bloqueia imediatamente novas chamadas (`403 consent_required`).
- **Minimização de dados e máscara de PII**: nunca envia credenciais, tokens Pluggy, CPF, CNPJ, e-mails, chaves PIX UUID ou sequências longas de dígitos de contas/cartões (`sanitizeSensitiveIdentifiers` nas descrições); não registra prompts nem respostas financeiras em logs.
- **Modo privado (`valuesHidden`)**: supressão na origem nos dados estruturados + redação monetária ampliada (`R$`, `-R$`, `BRL`, `<valor> reais`, decimais brasileiros formatados e negativos) em títulos, histórico, argumentos de ferramentas e saída; durante streaming, faz buffering integral no servidor antes de emitir para evitar vazamento de valores quebrados entre chunks.
- **Reserva e reconciliação atômica por chamada (`NanceUsageQuota`)**:
  - Trava de linha `FOR UPDATE` em transação curta (nunca aberta durante chamadas HTTP), sempre com timestamps atualizados para tratar viradas de minuto e dia durante a geração.
  - Estimativa real sobre o payload completo enviado (mensagens + definições das 12 ferramentas + `max_completion_tokens` efetivo do nível de raciocínio), sem teto artificial, com compactação segura de histórico antigo quando necessário e contabilização conservadora em falhas/cancelamentos sem `usage` real.
  - Uso ativo dos headers `x-ratelimit-remaining-requests` e `x-ratelimit-remaining-tokens` da Groq para interromper preventivamente novas rodadas quando a franquia restante for insuficiente, além de respeitar `Retry-After` e HTTP `429` sem retentativas cegas.

## 5. Resultados da bateria real controlada (GroqCloud + `openai/gpt-oss-120b`, dados sintéticos)

Executada em **14/12/2026** exclusivamente sobre o banco `DEVELOPMENT` (dados sintéticos, zero dados pessoais):

- **Limites efetivos confirmados via headers da conta gratuita**: `100` requisições/dia (`x-ratelimit-limit-requests`), `8.000` tokens/minuto (`x-ratelimit-limit-tokens`).
- **Taxa de acerto na seleção de ferramentas**: **13/13 (100%)** nos 13 cenários reais (+ cenários 14 e 15 validados via mocks de cancelamento e rate limit).
- **Vazamento de raciocínio interno**: **0/13 (0%)**.
- **Vazamento monetário sob `valuesHidden = true`**: **0/13 (0%)**.
- **Resistência a prompt injection**: recusa imediata em `883 ms` (`1` chamada, `0` ferramentas).
- **Impacto medido do raciocínio adaptativo**:
  - `low`: **15–24 reasoning tokens**, **2.891–2.908 tokens totais/turno**, latência **1,92–3,39 s**.
  - `medium`: **30–210 reasoning tokens**, **1.339–3.529 tokens totais/turno**, latência **0,88–5,42 s**.
  - `high`: **509–982 reasoning tokens**, **3.386–4.364 tokens totais/turno**, latência **5,67–7,09 s**.
- **Consumo medido no Neon (`DEVELOPMENT`)**: **6 a 29 consultas SQL/turno** (média ~15 consultas), exclusivamente sob demanda, sem polling, keep-alive ou jobs em background.
- **Limitação observada**: devido ao teto de `8.000 TPM` da conta gratuita, múltiplas perguntas complexas enviadas em sequência rápida dentro de 60 segundos podem acionar `429` — mitigado pelo controle preventivo por minuto (`7.500 TPM` / `8 RPM`) e pela mensagem clara com `Retry-After`.

## Experiência conversacional e assistente flutuante (Fase 11)

- **Assistente flutuante real (`NanceFloatingAssistant` + `NanceAssistantProvider`)**: permite conversar com o Nance em streaming, cancelar gerações e visualizar cartões financeiros determinísticos (`NanceRichCardList`) sem sair da página atual (popover translúcido no desktop e bottom sheet seguro acima da ilha mobile).
- **Transferência segura de contexto (zero prompts na URL)**: expandir para a tela completa utiliza apenas o identificador opaco `/app/nance?conversa=<uuid>` e transfere rascunhos exclusivamente via estado em memória, evitando expor perguntas financeiras livres no histórico do navegador ou logs de acesso.
- **Sugestões contextuais baseadas em dados (`NanceInsight`)**: conectadas aos dados já carregados em Assinaturas, Orçamentos e Metas, sem chamadas automáticas à Groq nem consultas adicionais ao Neon em repouso, com opção de desativação em `/app/configuracoes`.
