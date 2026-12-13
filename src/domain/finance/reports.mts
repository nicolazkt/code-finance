import Decimal from "decimal.js";
import {
  resolveCashFlow,
  type FinancialRecordWithOriginal,
} from "./cash-flow.mts";
import type { BudgetEvaluation } from "./budgets.mts";
import type { GoalsSummary } from "./goals.mts";
import { isoDay } from "./values.mts";

const Total = Decimal.clone({ precision: 48 });

export type ReportPeriod = "month" | "quarter" | "year";

export type ReportMonthlyRow = {
  month: string;
  income: string;
  expense: string;
  savings: string;
  savingsRatePercent: number | null;
};

export type ReportCategoryRow = {
  category: string;
  amount: string;
  sharePercent: number;
  count: number;
};

export type FinancialReportSummary = {
  from: string;
  to: string;
  institutionFilter: string | null;
  totalIncome: string;
  totalExpense: string;
  netResult: string;
  savingsRatePercent: number | null;
  monthlySeries: ReportMonthlyRow[];
  categories: ReportCategoryRow[];
  transactionCount: number;
};

export function buildFinancialReport({
  rows,
  from,
  to,
  institutionByAccountId,
  institutionFilter,
}: {
  rows: FinancialRecordWithOriginal[];
  from: string;
  to: string;
  institutionByAccountId: ReadonlyMap<string, string>;
  institutionFilter: string | null;
}): FinancialReportSummary {
  const resolved = resolveCashFlow(rows);
  let totalIncome = new Total(0);
  let totalExpense = new Total(0);
  let transactionCount = 0;

  const byMonth = new Map<string, { income: Decimal; expense: Decimal }>();
  const byCategory = new Map<string, { amount: Decimal; count: number }>();

  for (const { row, entry, category } of resolved) {
    if (row.selected === false || row.currency !== "BRL" || !entry) continue;
    const day = isoDay(row.movementDate);
    if (day < from || day > to) continue;
    if (institutionFilter) {
      const inst = institutionByAccountId.get(row.accountId);
      if (inst !== institutionFilter) continue;
    }

    const ym = day.slice(0, 7);
    const bucket = byMonth.get(ym) ?? {
      income: new Total(0),
      expense: new Total(0),
    };
    const amt = new Total(entry.amount);
    transactionCount += 1;

    if (entry.kind === "income") {
      totalIncome = totalIncome.plus(amt);
      bucket.income = bucket.income.plus(amt);
    } else {
      totalExpense = totalExpense.plus(amt);
      bucket.expense = bucket.expense.plus(amt);
      const catBucket = byCategory.get(category) ?? {
        amount: new Total(0),
        count: 0,
      };
      catBucket.amount = catBucket.amount.plus(amt);
      catBucket.count += 1;
      byCategory.set(category, catBucket);
    }
    byMonth.set(ym, bucket);
  }

  const clampedIncome = Total.max(0, totalIncome);
  const clampedExpense = Total.max(0, totalExpense);
  const netResult = clampedIncome.minus(clampedExpense);
  const savingsRatePercent = clampedIncome.gt(0)
    ? Math.round(netResult.div(clampedIncome).times(1000).toNumber()) / 10
    : null;

  const monthlySeries: ReportMonthlyRow[] = [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, data]) => {
      const inc = Total.max(0, data.income);
      const exp = Total.max(0, data.expense);
      const sav = inc.minus(exp);
      return {
        month,
        income: inc.toFixed(2),
        expense: exp.toFixed(2),
        savings: sav.toFixed(2),
        savingsRatePercent: inc.gt(0)
          ? Math.round(sav.div(inc).times(1000).toNumber()) / 10
          : null,
      };
    });

  const categories: ReportCategoryRow[] = [...byCategory.entries()]
    .filter(([, data]) => data.amount.gt(0))
    .sort(([, a], [, b]) => b.amount.cmp(a.amount))
    .map(([category, data]) => ({
      category,
      amount: data.amount.toFixed(2),
      sharePercent: clampedExpense.gt(0)
        ? Math.round(data.amount.div(clampedExpense).times(1000).toNumber()) /
          10
        : 0,
      count: data.count,
    }));

  return {
    from,
    to,
    institutionFilter,
    totalIncome: clampedIncome.toFixed(2),
    totalExpense: clampedExpense.toFixed(2),
    netResult: netResult.toFixed(2),
    savingsRatePercent,
    monthlySeries,
    categories,
    transactionCount,
  };
}

const PURE_DECIMAL_RE = /^-?\d+(?:\.\d+)?$/;
const CSV_FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection (CSV injection / DDE) for text
 * cells and RFC-4180 quotes values safely. Pure numeric strings matching
 * /^-?\d+(\.\d+)?$/ pass cleanly as numeric values when marked numeric=true.
 */
export function sanitizeCsvCell(
  value: string | number | null | undefined,
  { numeric = false }: { numeric?: boolean } = {},
): string {
  if (value === null || value === undefined) return "";
  const raw = String(value)
    .replace(/\r\n/g, " ")
    .replace(/[\r\n]/g, " ");
  let safe = raw;
  if (numeric) {
    const trimmed = raw.trim();
    if (trimmed !== "" && !PURE_DECIMAL_RE.test(trimmed)) {
      safe = CSV_FORMULA_TRIGGER_RE.test(trimmed) ? `'${raw}` : raw;
    }
  } else {
    const leading = raw.trimStart();
    if (
      CSV_FORMULA_TRIGGER_RE.test(raw) ||
      CSV_FORMULA_TRIGGER_RE.test(leading)
    ) {
      safe = `'${raw}`;
    }
  }
  if (/[",;\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export type CsvReportSection = "monthly" | "categories" | "budgets" | "goals";

export function serializeReportCsv({
  section,
  report,
  budget,
  budgetsInPeriod,
  goals,
  institutionLabel = "Todas as instituicoes",
}: {
  section: CsvReportSection;
  report: FinancialReportSummary;
  budget: BudgetEvaluation;
  /** Optional list of all monthly budgets inside the selected report period [from..to]. */
  budgetsInPeriod?: BudgetEvaluation[];
  goals: GoalsSummary;
  institutionLabel?: string;
}): { filename: string; content: string; columns: readonly string[] } {
  const lines: string[] = [];
  let columns: readonly string[];
  const periodRangeLabel = `${report.from} a ${report.to}`;

  if (section === "monthly") {
    columns = [
      "mes",
      "receitas_brl",
      "despesas_brl",
      "saldo_mensal_brl",
      "taxa_poupanca_pct",
      "escopo_periodo",
      "escopo_instituicao",
      "tipo_escopo",
    ];
    lines.push(columns.join(","));
    for (const row of report.monthlySeries) {
      lines.push(
        [
          sanitizeCsvCell(row.month),
          sanitizeCsvCell(row.income, { numeric: true }),
          sanitizeCsvCell(row.expense, { numeric: true }),
          sanitizeCsvCell(row.savings, { numeric: true }),
          sanitizeCsvCell(row.savingsRatePercent ?? "", { numeric: true }),
          sanitizeCsvCell(periodRangeLabel),
          sanitizeCsvCell(institutionLabel),
          sanitizeCsvCell("periodo_e_instituicao"),
        ].join(","),
      );
    }
  } else if (section === "categories") {
    columns = [
      "categoria",
      "despesa_brl",
      "participacao_pct",
      "lancamentos",
      "escopo_periodo",
      "escopo_instituicao",
      "tipo_escopo",
    ];
    lines.push(columns.join(","));
    for (const row of report.categories) {
      lines.push(
        [
          sanitizeCsvCell(row.category),
          sanitizeCsvCell(row.amount, { numeric: true }),
          sanitizeCsvCell(row.sharePercent, { numeric: true }),
          sanitizeCsvCell(row.count, { numeric: true }),
          sanitizeCsvCell(periodRangeLabel),
          sanitizeCsvCell(institutionLabel),
          sanitizeCsvCell("periodo_e_instituicao"),
        ].join(","),
      );
    }
  } else if (section === "budgets") {
    columns = [
      "mes",
      "categoria",
      "limite_brl",
      "gasto_total_brl",
      "gasto_confirmado_brl",
      "gasto_provisorio_brl",
      "restante_brl",
      "utilizado_pct",
      "projecao_brl",
      "situacao",
      "escopo_periodo",
      "tipo_escopo",
    ];
    lines.push(columns.join(","));
    const list =
      budgetsInPeriod && budgetsInPeriod.length > 0
        ? budgetsInPeriod
        : [budget];
    for (const item of list) {
      if (item.overallLimit !== null) {
        lines.push(
          [
            sanitizeCsvCell(item.month),
            sanitizeCsvCell("Orcamento geral"),
            sanitizeCsvCell(item.overallLimit, { numeric: true }),
            sanitizeCsvCell(item.totalSpent, { numeric: true }),
            sanitizeCsvCell(item.confirmedSpent, { numeric: true }),
            sanitizeCsvCell(item.provisionalSpent, { numeric: true }),
            sanitizeCsvCell(item.remaining ?? "", { numeric: true }),
            sanitizeCsvCell(item.percentUsed ?? "", { numeric: true }),
            sanitizeCsvCell(item.projectedTotal, { numeric: true }),
            sanitizeCsvCell(item.overallStatus ?? ""),
            sanitizeCsvCell(periodRangeLabel),
            sanitizeCsvCell("periodo_consolidado_todas_instituicoes"),
          ].join(","),
        );
      }
      for (const cat of item.categories) {
        lines.push(
          [
            sanitizeCsvCell(item.month),
            sanitizeCsvCell(cat.categoryName),
            sanitizeCsvCell(cat.limit, { numeric: true }),
            sanitizeCsvCell(cat.spent, { numeric: true }),
            sanitizeCsvCell(cat.confirmedSpent, { numeric: true }),
            sanitizeCsvCell(cat.provisionalSpent, { numeric: true }),
            sanitizeCsvCell(cat.remaining, { numeric: true }),
            sanitizeCsvCell(cat.percentUsed, { numeric: true }),
            sanitizeCsvCell(cat.projectedTotal, { numeric: true }),
            sanitizeCsvCell(cat.status),
            sanitizeCsvCell(periodRangeLabel),
            sanitizeCsvCell("periodo_consolidado_todas_instituicoes"),
          ].join(","),
        );
      }
    }
  } else {
    columns = [
      "meta",
      "tipo",
      "situacao",
      "objetivo_brl",
      "acumulado_brl",
      "origem_progresso",
      "restante_brl",
      "progresso_pct",
      "prazo",
      "aporte_mensal_sugerido_brl",
      "recurso_vinculado",
      "tipo_escopo",
    ];
    lines.push(columns.join(","));
    for (const goal of goals.goals) {
      lines.push(
        [
          sanitizeCsvCell(goal.name),
          sanitizeCsvCell(goal.kind),
          sanitizeCsvCell(goal.status),
          sanitizeCsvCell(goal.targetAmount, { numeric: true }),
          sanitizeCsvCell(goal.accumulatedAmount, { numeric: true }),
          sanitizeCsvCell(goal.progressSource),
          sanitizeCsvCell(goal.remainingAmount, { numeric: true }),
          sanitizeCsvCell(goal.progressPercent, { numeric: true }),
          sanitizeCsvCell(goal.targetDate ?? ""),
          sanitizeCsvCell(goal.suggestedMonthlyContribution ?? "", {
            numeric: true,
          }),
          sanitizeCsvCell(goal.linkedResourceLabel ?? ""),
          sanitizeCsvCell("escopo_global_atual_todas_instituicoes"),
        ].join(","),
      );
    }
  }

  // UTF-8 BOM for proper Excel pt-BR decoding
  const content = `\uFEFF${lines.join("\r\n")}\r\n`;
  const filename = `code-finance-${section}-${report.from}-a-${report.to}.csv`;
  return { filename, content, columns };
}
