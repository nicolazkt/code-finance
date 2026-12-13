import Decimal from "decimal.js";
import { normalizedEvidence } from "../../domain/finance/category-catalog.mts";
import { dashboardRange } from "../../domain/finance/dashboard.mts";
import { experienceRange } from "../../domain/finance/experience-analytics.mts";
import {
  simulateCategoryReduction,
  simulateGoalContribution,
  simulateLargePurchase,
  simulateRecurringExpense,
  simulateSubscriptionCut,
  type SimulationModuleLink,
} from "../../domain/finance/simulations.mts";
import {
  addDays,
  currentBrazilianDay,
  isoDay,
} from "../../domain/finance/values.mts";
import type { PrismaClient } from "../../generated/prisma/client.mts";
import {
  readExperienceFlow,
  readExperienceIntelligence,
} from "../data/experience-analytics.mts";
import { readFinanceDashboard } from "../data/finance-dashboard.mts";
import {
  accountDisplayName,
  institutionName,
} from "../data/financial-workspace.mts";
import { readIntegratedPlanning } from "../data/planning.mts";
import { readSubscriptionsWorkspace } from "../data/subscriptions.mts";
import type { OpenAiToolDefinition } from "./nance-provider.mts";

export type NanceToolContext = {
  db: PrismaClient;
  userId: string;
  valuesHidden: boolean;
  healthTarget: number;
  now: Date;
};

export type NanceToolExecution = {
  data: Record<string, unknown>;
  moduleLinks: SimulationModuleLink[];
};

export const NANCE_TOOL_LABELS: Record<string, string> = {
  get_period_summary: "Resumo do período",
  search_transactions: "Movimentações filtradas",
  get_categories_breakdown: "Categorias de gastos e receitas",
  get_budgets_status: "Orçamentos do mês",
  get_goals_progress: "Metas financeiras",
  get_subscriptions_summary: "Assinaturas e recorrências",
  get_accounts_and_wealth: "Contas e patrimônio",
  get_cards_and_bills: "Cartões e faturas",
  get_investments_summary: "Investimentos e liquidez",
  get_financial_health: "Saúde financeira",
  get_monthly_planning: "Planejamento mensal",
  run_financial_simulation: "Simulação financeira",
};

const HIDDEN_TOKEN = "[valor oculto]";

function money(
  value: string | number | null | undefined,
  hidden: boolean,
): string | null {
  if (value === null || value === undefined) return null;
  if (hidden) return HIDDEN_TOKEN;
  const num = new Decimal(String(value));
  return `R$ ${num.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2)}`;
}

function sanitizeLabel(text: string | null | undefined, max = 64): string {
  if (!text) return "Sem descrição";
  return text.replace(/\s+/g, " ").trim().slice(0, max);
}

function sanitizeSimulationForPrivacy(
  sim: ReturnType<typeof simulateLargePurchase>,
  hidden: boolean,
) {
  if (!hidden) return sim;
  const redactMap = (obj: Record<string, string | number | null>) => {
    const out: Record<string, string | number | null> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== null && typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v)) {
        out[k] = HIDDEN_TOKEN;
      } else {
        out[k] = v;
      }
    }
    return out;
  };
  return {
    ...sim,
    observed: redactMap(sim.observed),
    projected: redactMap(sim.projected),
    summary:
      "Simulação calculada no servidor com privacidade ativa (valores monetários ocultados).",
  };
}

export const NANCE_TOOL_DEFINITIONS: OpenAiToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "get_period_summary",
      description:
        "Consulta receitas, despesas líquidas, resultado e comparação com o período anterior (month, quarter ou year).",
      parameters: {
        type: "object",
        properties: {
          period: {
            type: "string",
            enum: ["month", "quarter", "year"],
            description:
              "Período desejado: month (este mês), quarter (3 meses) ou year (12 meses).",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_transactions",
      description:
        "Busca movimentações filtradas por período, categoria, direção (expense/income) ou termo de busca. Retorna no máximo 15 itens sanitizados.",
      parameters: {
        type: "object",
        properties: {
          period: { type: "string", enum: ["month", "quarter", "year"] },
          kind: { type: "string", enum: ["expense", "income"] },
          query: {
            type: "string",
            description: "Texto para filtrar descrição ou categoria.",
          },
          limit: { type: "number", description: "Máximo de itens (1 a 15)." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_categories_breakdown",
      description:
        "Lista as principais categorias de despesas ou receitas em um período, com totais, participação e variação.",
      parameters: {
        type: "object",
        properties: {
          period: { type: "string", enum: ["month", "quarter", "year"] },
          kind: { type: "string", enum: ["expense", "income"] },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_budgets_status",
      description:
        "Consulta o orçamento mensal geral e por categoria, consumo atual, restante, ritmo e projeção de encerramento.",
      parameters: {
        type: "object",
        properties: {
          month: {
            type: "string",
            description: "Mês no formato YYYY-MM (opcional, padrão mês atual).",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_goals_progress",
      description:
        "Consulta metas financeiras ativas, progresso, aportes, prazos e capacidade mensal estimada.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "get_subscriptions_summary",
      description:
        "Consulta assinaturas digitais, serviços recorrentes, contas fixas, parcelas temporárias, aumentos de preço e próximas cobranças.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "get_accounts_and_wealth",
      description:
        "Consulta saldos bancários observados, composição por instituição, estimativa patrimonial e estado da cobertura.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "get_cards_and_bills",
      description:
        "Consulta cartões de crédito, faturas próximas, pagamentos registrados e parcelamentos ativos.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "get_investments_summary",
      description:
        "Consulta carteira de investimentos observada, distribuição por classe e faixas de liquidez (imediata, resgatável, desconhecida, bloqueada).",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "get_financial_health",
      description:
        "Consulta saúde financeira (pontuação consolidada ou estimada, faixa de incerteza, 6 indicadores, gasto habitual, reserva e previsão de 30 dias).",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "get_monthly_planning",
      description:
        "Consulta planejamento mensal integrado: renda observada, compromissos, orçamento, projeção realista, aportes em metas e margem restante.",
      parameters: {
        type: "object",
        properties: {
          month: { type: "string", description: "Mês YYYY-MM (opcional)." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_financial_simulation",
      description:
        "Executa uma simulação financeira determinística usando o motor real do sistema: large_purchase, recurring_expense, goal_contribution, subscription_cut ou category_reduction.",
      parameters: {
        type: "object",
        required: ["type"],
        properties: {
          type: {
            type: "string",
            enum: [
              "large_purchase",
              "recurring_expense",
              "goal_contribution",
              "subscription_cut",
              "category_reduction",
            ],
          },
          amount: {
            type: "number",
            description:
              "Valor em reais (ex: preço da compra, custo mensal, aporte mensal ou valor alvo).",
          },
          installments: {
            type: "number",
            description:
              "Número de parcelas (para large_purchase; padrão 1 = à vista).",
          },
          goalName: {
            type: "string",
            description:
              "Nome da meta existente ou simulada (para goal_contribution).",
          },
          targetAmount: {
            type: "number",
            description:
              "Valor objetivo da meta (opcional se já existir meta com goalName).",
          },
          categoryName: {
            type: "string",
            description: "Nome da categoria (para category_reduction).",
          },
          reductionPercent: {
            type: "number",
            description:
              "Percentual de redução (0 a 100, para category_reduction).",
          },
          subscriptionNames: {
            type: "array",
            items: { type: "string" },
            description:
              "Nomes de assinaturas para simular corte (opcional; se omitido usa até 3 principais).",
          },
        },
      },
    },
  },
];

export async function executeNanceTool(
  name: string,
  rawArgs: Record<string, unknown>,
  ctx: NanceToolContext,
): Promise<NanceToolExecution> {
  const { db, userId, valuesHidden, healthTarget, now } = ctx;
  const period =
    rawArgs.period === "quarter" || rawArgs.period === "year"
      ? rawArgs.period
      : "month";

  switch (name) {
    case "get_period_summary": {
      const range = dashboardRange(period, now);
      const dash = await readFinanceDashboard(db, userId, range);
      return {
        data: {
          period,
          from: isoDay(range.from),
          to: isoDay(range.to),
          privacyMode: valuesHidden,
          income: money(dash.flow.period.income, valuesHidden),
          expense: money(dash.flow.period.expense, valuesHidden),
          netResult: money(dash.flow.period.result, valuesHidden),
          previousIncome: money(dash.flow.previous.income, valuesHidden),
          previousExpense: money(dash.flow.previous.expense, valuesHidden),
          unresolvedRefundsCount: dash.flow.unresolvedRefunds,
          monthlySeries: dash.flow.months.slice(-6).map((m) => ({
            month: m.month,
            income: money(m.income, valuesHidden),
            expense: money(m.expense, valuesHidden),
          })),
        },
        moduleLinks: [
          { label: "Abrir Visão geral", href: "/app" },
          { label: "Abrir Relatórios", href: "/app/relatorios" },
        ],
      };
    }

    case "search_transactions": {
      const kind = rawArgs.kind === "income" ? "income" : "expense";
      const query =
        typeof rawArgs.query === "string"
          ? (normalizedEvidence(rawArgs.query) ??
            rawArgs.query.toLowerCase().trim())
          : "";
      const limit = Math.min(15, Math.max(1, Number(rawArgs.limit) || 10));
      const range = experienceRange({ periodo: period }, now);
      const flow = await readExperienceFlow(db, userId, range, kind, {});
      const filtered = flow.movements.filter((m) => {
        if (!query) return true;
        const hay =
          normalizedEvidence(
            `${m.party ?? ""} ${m.category.label} ${m.institution}`,
          ) ?? "";
        return hay.includes(query);
      });
      const totalMatched = filtered.reduce(
        (sum, m) => sum.plus(m.amount),
        new Decimal(0),
      );
      return {
        data: {
          period,
          kind,
          query: query || null,
          matchedCount: filtered.length,
          matchedTotal: money(totalMatched.toFixed(2), valuesHidden),
          sample: filtered.slice(0, limit).map((m) => ({
            date: m.day,
            label: sanitizeLabel(m.party ?? m.category.label, 48),
            category: m.category.label,
            amount: money(m.amount.toString(), valuesHidden),
          })),
        },
        moduleLinks: [{ label: "Abrir Transações", href: "/app/transacoes" }],
      };
    }

    case "get_categories_breakdown": {
      const kind = rawArgs.kind === "income" ? "income" : "expense";
      const range = experienceRange({ periodo: period }, now);
      const flow = await readExperienceFlow(db, userId, range, kind, {});
      const totalDec =
        flow.metrics.total !== null ? new Decimal(flow.metrics.total) : null;
      return {
        data: {
          period,
          kind,
          total: money(flow.metrics.total, valuesHidden),
          previousTotal: money(flow.metrics.previous, valuesHidden),
          categories: flow.categories.slice(0, 10).map((c) => ({
            name: c.label,
            total: money(c.amount, valuesHidden),
            sharePercent:
              totalDec && totalDec.gt(0)
                ? Math.round(
                    new Decimal(c.amount).div(totalDec).times(100).toNumber(),
                  )
                : null,
          })),
        },
        moduleLinks: [
          {
            label: kind === "income" ? "Abrir Receitas" : "Abrir Despesas",
            href: kind === "income" ? "/app/receitas" : "/app/despesas",
          },
          { label: "Abrir Categorias", href: "/app/transacoes/categorias" },
        ],
      };
    }

    case "get_budgets_status": {
      const month =
        typeof rawArgs.month === "string" && /^\d{4}-\d{2}$/.test(rawArgs.month)
          ? rawArgs.month
          : undefined;
      const planning = await readIntegratedPlanning(db, userId, {
        month,
        healthTarget,
        now,
      });
      const b = planning.budgets.evaluation;
      return {
        data: {
          month: b.month,
          overallLimit: money(b.overallLimit, valuesHidden),
          spent: money(b.totalSpent, valuesHidden),
          remaining: money(b.remaining, valuesHidden),
          percentUsed: b.percentUsed,
          status: b.overallStatus,
          projectedEndOfMonth: money(b.projectedTotal, valuesHidden),
          categories: b.categories.slice(0, 8).map((c) => ({
            name: c.categoryName,
            limit: money(c.limit, valuesHidden),
            spent: money(c.spent, valuesHidden),
            percentUsed: c.percentUsed,
            status: c.status,
          })),
        },
        moduleLinks: [{ label: "Abrir Orçamentos", href: "/app/orcamentos" }],
      };
    }

    case "get_goals_progress": {
      const planning = await readIntegratedPlanning(db, userId, {
        healthTarget,
        now,
      });
      const g = planning.goals.summary;
      return {
        data: {
          activeCount: g.activeCount,
          completedCount: g.completedCount,
          totalTarget: money(g.totalTargetActive, valuesHidden),
          totalAccumulated: money(g.totalAccumulatedActive, valuesHidden),
          goals: g.goals.slice(0, 8).map((item) => ({
            name: item.name,
            status: item.status,
            target: money(item.targetAmount, valuesHidden),
            accumulated: money(item.accumulatedAmount, valuesHidden),
            progressPercent: item.progressPercent,
            targetDate: item.targetDate,
            suggestedMonthlyContribution: money(
              item.suggestedMonthlyContribution,
              valuesHidden,
            ),
            isOverdue: item.isOverdue,
          })),
        },
        moduleLinks: [{ label: "Abrir Metas", href: "/app/metas" }],
      };
    }

    case "get_subscriptions_summary": {
      const { analysis } = await readSubscriptionsWorkspace(db, userId, {
        now,
      });
      return {
        data: {
          activeCount: analysis.activeCount,
          digitalCount: analysis.digitalCount,
          digitalMonthlyEquivalent: money(
            analysis.digitalMonthlyEquivalent,
            valuesHidden,
          ),
          totalRecurringMonthlyEquivalent: money(
            analysis.totalRecurringMonthlyEquivalent,
            valuesHidden,
          ),
          totalRecurringAnnualEquivalent: money(
            analysis.totalRecurringAnnualEquivalent,
            valuesHidden,
          ),
          installmentsCount: analysis.installments.length,
          installmentsMonthlyTotal: money(
            analysis.installmentsMonthlyTotal,
            valuesHidden,
          ),
          activeSubscriptions: analysis.active.slice(0, 12).map((s) => ({
            name: s.displayName,
            kind: s.categoryKind,
            cadence: s.cadence,
            lastAmount: money(s.lastAmount, valuesHidden),
            monthlyEquivalent: money(s.monthlyEquivalent, valuesHidden),
            nextExpectedDate: s.nextExpectedDate,
            priceChangePercent: s.priceChange?.percent ?? null,
            possibleDuplicate: s.possibleDuplicate,
          })),
          possibleCount: analysis.possible.length,
        },
        moduleLinks: [{ label: "Abrir Assinaturas", href: "/app/assinaturas" }],
      };
    }

    case "get_accounts_and_wealth": {
      const dash = await readFinanceDashboard(
        db,
        userId,
        dashboardRange("month", now),
      );
      return {
        data: {
          bankBalanceTotal: money(dash.balances.value, valuesHidden),
          investmentsTotal: money(dash.investments.value, valuesHidden),
          estimatedNetWealth: money(dash.wealth.value, valuesHidden),
          ambiguousOverlapConnections: dash.wealth.ambiguousConnections,
          institutions: dash.institutions.slice(0, 8).map((inst) => ({
            name: inst.name,
            bankTotal: money(inst.bank, valuesHidden),
            investmentsTotal: money(inst.investments, valuesHidden),
            accounts: inst.accounts.slice(0, 6).map((a) => ({
              name: a.name,
              balance: money(a.balance, valuesHidden),
            })),
          })),
        },
        moduleLinks: [
          { label: "Abrir Contas", href: "/app/contas" },
          { label: "Abrir Visão geral", href: "/app" },
        ],
      };
    }

    case "get_cards_and_bills": {
      const today = currentBrazilianDay(now);
      const horizon = addDays(today, 35);
      const [cards, bills, subs] = await Promise.all([
        db.account.findMany({
          where: { userId, type: "CREDIT" },
          select: {
            id: true,
            name: true,
            displayName: true,
            type: true,
            balance: true,
            creditLimit: true,
            availableCreditLimit: true,
            connection: {
              select: { institution: true, displayName: true, source: true },
            },
          },
        }),
        db.creditCardBill.findMany({
          where: {
            userId,
            dueDate: { gte: addDays(today, -15), lte: horizon },
          },
          orderBy: { dueDate: "asc" },
          take: 8,
          select: {
            dueDate: true,
            totalAmount: true,
            currency: true,
            account: { select: { name: true, displayName: true, type: true } },
            payments: {
              where: { userId },
              select: { amount: true, currency: true },
            },
          },
        }),
        readSubscriptionsWorkspace(db, userId, { now }),
      ]);
      return {
        data: {
          cardsCount: cards.length,
          cards: cards.map((c) => ({
            name: accountDisplayName(c),
            institution: institutionName(c.connection),
            currentBalance: money(c.balance?.toString() ?? null, valuesHidden),
            creditLimit: money(c.creditLimit?.toString() ?? null, valuesHidden),
          })),
          upcomingBills: bills.map((b) => {
            const paid = b.payments
              .filter((p) => p.currency === b.currency && p.amount !== null)
              .reduce(
                (s, p) => s.plus(new Decimal(p.amount!.toString()).abs()),
                new Decimal(0),
              );
            return {
              card: accountDisplayName(b.account),
              dueDate: b.dueDate ? isoDay(b.dueDate) : null,
              totalAmount: money(
                b.totalAmount?.toString() ?? null,
                valuesHidden,
              ),
              paidRecorded: money(
                paid.gt(0) ? paid.toFixed(2) : null,
                valuesHidden,
              ),
            };
          }),
          activeInstallmentsCount: subs.analysis.installments.length,
          activeInstallmentsMonthly: money(
            subs.analysis.installmentsMonthlyTotal,
            valuesHidden,
          ),
        },
        moduleLinks: [{ label: "Abrir Cartões", href: "/app/cartoes" }],
      };
    }

    case "get_investments_summary": {
      const [dash, intel] = await Promise.all([
        readFinanceDashboard(db, userId, dashboardRange("month", now)),
        readExperienceIntelligence(db, userId, { healthTarget, now }),
      ]);
      return {
        data: {
          positionsIncluded: dash.investments.known,
          totalInvested: money(dash.investments.value, valuesHidden),
          byClass: dash.assetTypes.slice(0, 8).map((c) => ({
            className: c.name,
            total: money(c.amount, valuesHidden),
          })),
          liquidityTiers: {
            immediateBankAndConfirmed: money(
              intel.expenseEstimate.immediateLiquidity,
              valuesHidden,
            ),
            potentiallyRedeemable: money(
              intel.expenseEstimate.potentiallyRedeemableLiquidity,
              valuesHidden,
            ),
            unknownLiquidity: money(
              intel.expenseEstimate.unknownLiquidityTotal,
              valuesHidden,
            ),
            locked: money(
              intel.expenseEstimate.lockedInvestmentsTotal,
              valuesHidden,
            ),
          },
        },
        moduleLinks: [
          { label: "Abrir Investimentos", href: "/app/investimentos" },
        ],
      };
    }

    case "get_financial_health": {
      const intel = await readExperienceIntelligence(db, userId, {
        healthTarget,
        now,
      });
      return {
        data: {
          assessmentState: intel.health.assessmentState,
          score: valuesHidden ? null : intel.health.score,
          scoreRange: valuesHidden ? null : intel.health.scoreRange,
          label: valuesHidden ? "Privacidade ativa" : intel.health.label,
          monetaryCoveragePercent: intel.health.coverage.monetaryPercent,
          comparableMonths: intel.health.comparableMonths,
          monthlyIncomeAverage: money(intel.history.income, valuesHidden),
          monthlyExpenseObserved: money(
            intel.expenseEstimate.netExpenseAverage,
            valuesHidden,
          ),
          habitualMonthlyExpense: money(
            intel.expenseEstimate.netExpenseReference,
            valuesHidden,
          ),
          estimatedMonthlySavings: money(
            intel.expenseEstimate.estimatedSavingsMonthly,
            valuesHidden,
          ),
          immediateLiquidity: money(
            intel.expenseEstimate.immediateLiquidity,
            valuesHidden,
          ),
          reserveMonths: valuesHidden
            ? null
            : intel.expenseEstimate.reserveMonths,
          next30DaysDisbursementForecast: money(
            intel.spendingForecast.totalExpected,
            valuesHidden,
          ),
          next30DaysCommitments: money(
            intel.obligationsForecast.total,
            valuesHidden,
          ),
          monthlyHistory: intel.monthlyHistory.slice(-6).map((m) => ({
            month: m.month,
            income: money(m.income, valuesHidden),
            expense: money(m.expense, valuesHidden),
            savings: money(m.savings, valuesHidden),
          })),
        },
        moduleLinks: [
          { label: "Abrir Saúde financeira", href: "/app/saude" },
          { label: "Abrir Insights", href: "/app/insights" },
        ],
      };
    }

    case "get_monthly_planning": {
      const month =
        typeof rawArgs.month === "string" && /^\d{4}-\d{2}$/.test(rawArgs.month)
          ? rawArgs.month
          : undefined;
      const planning = await readIntegratedPlanning(db, userId, {
        month,
        healthTarget,
        now,
      });
      const ov = planning.overview;
      return {
        data: {
          month: ov.month,
          observedMonthlyIncome: money(ov.observedMonthlyIncome, valuesHidden),
          knownCommitments: money(ov.knownCommitments, valuesHidden),
          overallBudgetLimit: money(ov.overallBudgetLimit, valuesHidden),
          realizedSpending: money(ov.realizedSpending, valuesHidden),
          projectedSpending: money(ov.projectedSpending, valuesHidden),
          plannedGoalContributions: money(
            ov.plannedGoalContributions,
            valuesHidden,
          ),
          remainingMargin: money(ov.remainingMargin, valuesHidden),
          realisticMargin: money(ov.realisticMargin, valuesHidden),
          compatibility: ov.compatibility,
          realisticDeficitRisk: ov.realisticDeficitRisk,
        },
        moduleLinks: [
          { label: "Abrir Orçamentos", href: "/app/orcamentos" },
          { label: "Abrir Metas", href: "/app/metas" },
        ],
      };
    }

    case "run_financial_simulation": {
      const simType = String(rawArgs.type || "");
      const [intel, planning, subs] = await Promise.all([
        readExperienceIntelligence(db, userId, { healthTarget, now }),
        readIntegratedPlanning(db, userId, { healthTarget, now }),
        readSubscriptionsWorkspace(db, userId, { now }),
      ]);

      if (simType === "large_purchase") {
        const sim = simulateLargePurchase({
          purchaseAmount: Number(rawArgs.amount) || 0,
          installments: Number(rawArgs.installments) || 1,
          immediateLiquidity: intel.expenseEstimate.immediateLiquidity,
          reserveDenominator: intel.expenseEstimate.reserveDenominator,
          monthlySavingsCapacity: intel.expenseEstimate.estimatedSavingsMonthly,
        });
        return {
          data: sanitizeSimulationForPrivacy(sim, valuesHidden),
          moduleLinks: sim.moduleLinks,
        };
      }

      if (simType === "recurring_expense") {
        const sim = simulateRecurringExpense({
          monthlyCost: Number(rawArgs.amount) || 0,
          monthlyIncome: intel.history.income,
          monthlyExpenseReference: intel.expenseEstimate.netExpenseAverage,
          currentRecurringMonthly:
            subs.analysis.totalRecurringMonthlyEquivalent,
        });
        return {
          data: sanitizeSimulationForPrivacy(sim, valuesHidden),
          moduleLinks: sim.moduleLinks,
        };
      }

      if (simType === "goal_contribution") {
        const requestedName =
          typeof rawArgs.goalName === "string" ? rawArgs.goalName.trim() : "";
        const normReq = normalizedEvidence(requestedName) ?? "";
        const matchedGoal = normReq
          ? planning.goals.summary.goals.find((g) =>
              (normalizedEvidence(g.name) ?? "").includes(normReq),
            )
          : planning.goals.summary.goals[0];

        const sim = simulateGoalContribution({
          goalName: requestedName || matchedGoal?.name || "Objetivo simulado",
          targetAmount:
            Number(rawArgs.targetAmount) ||
            (matchedGoal ? Number(matchedGoal.targetAmount) : 10_000),
          currentAccumulated: matchedGoal
            ? Number(matchedGoal.accumulatedAmount)
            : 0,
          monthlyContribution: Number(rawArgs.amount) || 0,
          observedSavingsCapacity:
            intel.expenseEstimate.estimatedSavingsMonthly,
        });
        return {
          data: sanitizeSimulationForPrivacy(sim, valuesHidden),
          moduleLinks: sim.moduleLinks,
        };
      }

      if (simType === "subscription_cut") {
        const requestedNames = Array.isArray(rawArgs.subscriptionNames)
          ? rawArgs.subscriptionNames
              .map((n) => normalizedEvidence(String(n)) ?? "")
              .filter(Boolean)
          : [];
        const candidates =
          requestedNames.length > 0
            ? subs.analysis.active.filter((s) =>
                requestedNames.some((q) =>
                  (normalizedEvidence(s.displayName) ?? "").includes(q),
                ),
              )
            : subs.analysis.active.slice(0, 3);
        const sim = simulateSubscriptionCut({
          cutItems: candidates.map((s) => ({
            name: s.displayName,
            monthlyEquivalent: s.monthlyEquivalent,
          })),
          currentRecurringMonthly:
            subs.analysis.totalRecurringMonthlyEquivalent,
          observedSavingsCapacity:
            intel.expenseEstimate.estimatedSavingsMonthly,
        });
        return {
          data: sanitizeSimulationForPrivacy(sim, valuesHidden),
          moduleLinks: sim.moduleLinks,
        };
      }

      if (simType === "category_reduction") {
        const range = experienceRange({ periodo: "quarter" }, now);
        const expFlow = await readExperienceFlow(
          db,
          userId,
          range,
          "expense",
          {},
        );
        const catReq =
          typeof rawArgs.categoryName === "string"
            ? (normalizedEvidence(rawArgs.categoryName) ?? "")
            : "";
        const matchedCat = catReq
          ? expFlow.categories.find((c) =>
              (normalizedEvidence(c.label) ?? "").includes(catReq),
            )
          : expFlow.categories[0];
        const monthlySpend = matchedCat
          ? new Decimal(matchedCat.amount).div(3).toFixed(2)
          : "0";
        const sim = simulateCategoryReduction({
          categoryLabel:
            matchedCat?.label ??
            (typeof rawArgs.categoryName === "string"
              ? rawArgs.categoryName
              : "Categoria"),
          currentMonthlySpend: monthlySpend,
          reductionPercent:
            rawArgs.reductionPercent !== undefined
              ? Number(rawArgs.reductionPercent)
              : undefined,
          reductionAmount:
            rawArgs.amount !== undefined ? Number(rawArgs.amount) : undefined,
          observedSavingsCapacity:
            intel.expenseEstimate.estimatedSavingsMonthly,
        });
        return {
          data: sanitizeSimulationForPrivacy(sim, valuesHidden),
          moduleLinks: sim.moduleLinks,
        };
      }

      return {
        data: { error: "Tipo de simulação não reconhecido." },
        moduleLinks: [],
      };
    }

    default:
      return {
        data: { error: `Ferramenta desconhecida: ${name}` },
        moduleLinks: [],
      };
  }
}
