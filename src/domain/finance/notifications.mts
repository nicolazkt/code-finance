import Decimal from "decimal.js";
import type { BudgetEvaluation } from "./budgets.mts";
import type { GoalsSummary } from "./goals.mts";
import type { MonthlyPlanningOverview } from "./planning.mts";
import type { SubscriptionsAnalysis } from "./subscriptions.mts";

const Total = Decimal.clone({ precision: 48 });

export type NotificationCategory =
  "subscriptions" | "bills" | "budgets" | "goals" | "sync" | "intelligence";

export type NotificationSeverity = "info" | "warning" | "critical" | "positive";

export const notificationCategoryLabels: Record<NotificationCategory, string> =
  {
    subscriptions: "Assinaturas",
    bills: "Cartões e compromissos",
    budgets: "Orçamentos",
    goals: "Metas",
    sync: "Sincronização",
    intelligence: "Inteligência financeira",
  };

export type NotificationPreferencesInput = {
  pushEnabled: boolean;
  notifySubscriptions: boolean;
  notifyBills: boolean;
  notifyBudgets: boolean;
  notifyGoals: boolean;
  notifySync: boolean;
  notifySyncSuccess: boolean;
  notifyIntelligence: boolean;
  dailyDigestEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: number; // 0..23 BRT
  quietHoursEnd: number; // 0..23 BRT
  detailedPushAllowed: boolean;
};

export const defaultNotificationPreferences: NotificationPreferencesInput = {
  pushEnabled: false,
  notifySubscriptions: true,
  notifyBills: true,
  notifyBudgets: true,
  notifyGoals: true,
  notifySync: true,
  notifySyncSuccess: false,
  notifyIntelligence: true,
  dailyDigestEnabled: false,
  quietHoursEnabled: true,
  quietHoursStart: 22,
  quietHoursEnd: 8,
  detailedPushAllowed: false,
};

export type NotificationCandidate = {
  dedupeKey: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  /** Displayed inside the authenticated app when values are visible (and in push ONLY when detailedPushAllowed && !hidden). */
  title: string;
  body: string;
  /** Strictly privacy-safe copy with ZERO amounts, balances, institutions, or private descriptions. Default for Web Push! */
  privateTitle: string;
  privateBody: string;
  /** Strictly internal /app/... route. */
  href: string;
  entityRef: string | null;
};

/**
 * Ensures notification links NEVER redirect outside the authenticated /app workspace.
 */
export function sanitizeNotificationHref(href: string): string {
  const trimmed = href.trim();
  if (
    trimmed.startsWith("/app") &&
    !trimmed.startsWith("//") &&
    !/[\r\n\0]/.test(trimmed)
  ) {
    return trimmed;
  }
  return "/app/notificacoes";
}

/**
 * Checks whether a given instant falls inside quiet hours in America/Sao_Paulo.
 * Supports overnight windows (e.g. 22 -> 8) and daytime windows (e.g. 13 -> 15).
 */
export function isWithinQuietHours(
  now: Date,
  enabled: boolean,
  startHour: number,
  endHour: number,
): boolean {
  if (!enabled) return false;
  const brtHour =
    Number(
      new Intl.DateTimeFormat("en-US", {
        hour: "2-digit",
        hour12: false,
        timeZone: "America/Sao_Paulo",
      }).format(now),
    ) % 24;
  if (startHour === endHour) return false;
  if (startHour < endHour) {
    return brtHour >= startHour && brtHour < endHour;
  }
  // Overnight window (e.g. 22:00 through 08:00)
  return brtHour >= startHour || brtHour < endHour;
}

export function isCategoryEnabled(
  prefs: NotificationPreferencesInput,
  category: NotificationCategory,
  isSyncSuccess = false,
): boolean {
  switch (category) {
    case "subscriptions":
      return prefs.notifySubscriptions;
    case "bills":
      return prefs.notifyBills;
    case "budgets":
      return prefs.notifyBudgets;
    case "goals":
      return prefs.notifyGoals;
    case "sync":
      return isSyncSuccess
        ? prefs.notifySync && prefs.notifySyncSuccess
        : prefs.notifySync;
    case "intelligence":
      return prefs.notifyIntelligence;
  }
}

/**
 * Selects the safe push payload text respecting BOTH detailedPushAllowed and
 * the owner's privacy-hidden preference. Defaults strictly to generic lock-screen copy.
 */
export function resolvePushCopy(
  notification: Pick<
    NotificationCandidate,
    "title" | "body" | "privateTitle" | "privateBody" | "href"
  >,
  {
    detailedPushAllowed,
    valuesHidden,
  }: { detailedPushAllowed: boolean; valuesHidden: boolean },
): { title: string; body: string; url: string } {
  const allowDetail = detailedPushAllowed && !valuesHidden;
  return {
    title: allowDetail ? notification.title : notification.privateTitle,
    body: allowDetail ? notification.body : notification.privateBody,
    url: sanitizeNotificationHref(notification.href),
  };
}

// Known public browser Web Push service host suffixes (prevents SSRF to arbitrary hosts!)
const ALLOWED_PUSH_HOST_SUFFIXES = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
  "wns.windows.com",
  "push.services.mozilla.com",
];

function isPrivateOrBlockedHostname(host: string): boolean {
  const lower = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower === "::1" ||
    (lower.includes(":") &&
      (lower.startsWith("fe80:") ||
        lower.startsWith("fc") ||
        lower.startsWith("fd")))
  ) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Validates a Web Push subscription endpoint strictly against SSRF, local/private
 * network addresses, non-HTTPS protocols, embedded credentials, and non-push hosts.
 */
export function validatePushEndpoint(endpoint: string):
  | {
      ok: true;
      normalized: string;
    }
  | {
      ok: false;
      reason: string;
    } {
  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    return { ok: false, reason: "invalid-url" };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "https-required" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: "credentials-forbidden" };
  }
  if (parsed.port && parsed.port !== "443") {
    return { ok: false, reason: "non-standard-port" };
  }
  if (isPrivateOrBlockedHostname(parsed.hostname)) {
    return { ok: false, reason: "private-host-forbidden" };
  }
  const host = parsed.hostname.toLowerCase();
  const isAllowedVendor = ALLOWED_PUSH_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`),
  );
  if (!isAllowedVendor) {
    return { ok: false, reason: "unrecognized-push-service" };
  }
  return { ok: true, normalized: parsed.toString() };
}

export type SyncEventSummary = {
  expiredConnections: number;
  failedConnections: number;
  staleConnections: number;
  succeededConnections: number;
  dateKey: string;
};

export type UpcomingBillEvent = {
  id: string;
  cardName: string;
  dueDateIso: string;
  daysUntilDue: number;
};

/**
 * Pure deterministic event evaluator for the persistent notification center
 * and Web Push pipeline. Produces stable dedupe keys per event/entity/window so
 * repeated daily syncs never generate duplicate notifications.
 */
export function evaluateFinancialEvents({
  referenceDate,
  subscriptions,
  upcomingBills = [],
  budget,
  goals,
  planning,
  sync,
  monthlyExpenseChangePercent = null,
}: {
  referenceDate: string; // YYYY-MM-DD
  subscriptions?: SubscriptionsAnalysis | null;
  upcomingBills?: UpcomingBillEvent[];
  budget?: BudgetEvaluation | null;
  goals?: GoalsSummary | null;
  planning?: MonthlyPlanningOverview | null;
  sync?: SyncEventSummary | null;
  monthlyExpenseChangePercent?: number | null;
}): NotificationCandidate[] {
  const events: NotificationCandidate[] = [];
  const monthKey = referenceDate.slice(0, 7);

  // 1. Subscriptions events
  if (subscriptions) {
    for (const sub of subscriptions.active) {
      if (sub.priceChange) {
        events.push({
          dedupeKey: `evt:sub:price:${sub.signature}:${sub.lastChargeDate}`,
          category: "subscriptions",
          severity:
            sub.priceChange.direction === "increase" ? "warning" : "positive",
          title: `Alteração de valor em ${sub.displayName}`,
          body: `Nance observou variação de ${sub.priceChange.percent > 0 ? `+${sub.priceChange.percent}` : sub.priceChange.percent}% na última cobrança (${sub.accountName}).`,
          privateTitle: "Nance identificou alteração em uma assinatura",
          privateBody:
            "Uma cobrança recorrente mudou de valor em relação ao ciclo anterior. Abra o Code Finance para conferir.",
          href: "/app/assinaturas",
          entityRef: sub.signature,
        });
      }
      if (sub.possibleDuplicate) {
        events.push({
          dedupeKey: `evt:sub:dup:${sub.signature}:${sub.duplicateDates[0] ?? sub.lastChargeDate}`,
          category: "subscriptions",
          severity: "warning",
          title: `Possível cobrança repetida em ${sub.displayName}`,
          body: `Foram detectadas cobranças semelhantes em intervalo curto para ${sub.displayName}.`,
          privateTitle: "Possível cobrança recorrente repetida",
          privateBody:
            "Nance encontrou cobranças semelhantes em intervalo curto. Abra Assinaturas para revisar.",
          href: "/app/assinaturas",
          entityRef: sub.signature,
        });
      }
      if (sub.isNew) {
        events.push({
          dedupeKey: `evt:sub:new:${sub.signature}`,
          category: "subscriptions",
          severity: "info",
          title: `Nova cobrança recorrente: ${sub.displayName}`,
          body: `Nance identificou uma nova recorrência em ${sub.accountName}.`,
          privateTitle: "Nance identificou uma nova cobrança recorrente",
          privateBody:
            "Uma nova assinatura ou serviço recorrente foi detectado no seu histórico.",
          href: "/app/assinaturas",
          entityRef: sub.signature,
        });
      }
    }

    const soonCharges = subscriptions.upcomingCharges.filter(
      (u) => u.estimatedDate >= referenceDate,
    );
    const withinThreeDays = soonCharges.filter((u) => {
      const diff = Math.round(
        (new Date(`${u.estimatedDate}T00:00:00Z`).getTime() -
          new Date(`${referenceDate}T00:00:00Z`).getTime()) /
          86_400_000,
      );
      return diff >= 0 && diff <= 3;
    });
    if (withinThreeDays.length > 0) {
      const first = withinThreeDays[0];
      events.push({
        dedupeKey: `evt:sub:upcoming:${first.signature}:${first.estimatedDate}`,
        category: "subscriptions",
        severity: "info",
        title:
          withinThreeDays.length === 1
            ? `Cobrança estimada próxima: ${first.displayName}`
            : `${withinThreeDays.length} cobranças recorrentes previstas nos próximos dias`,
        body:
          withinThreeDays.length === 1
            ? `Previsão para ${first.estimatedDate} em ${first.accountName}.`
            : `A próxima cobrança estimada é ${first.displayName} em ${first.estimatedDate}.`,
        privateTitle: "Cobrança recorrente prevista nos próximos dias",
        privateBody:
          "Você possui cobranças de assinaturas ou serviços previstas na sua agenda.",
        href: "/app/assinaturas",
        entityRef: first.signature,
      });
    }
  }

  // 2. Cards & upcoming commitments
  for (const bill of upcomingBills) {
    if (bill.daysUntilDue >= 0 && bill.daysUntilDue <= 5) {
      events.push({
        dedupeKey: `evt:bill:due:${bill.id}:${bill.dueDateIso}`,
        category: "bills",
        severity: bill.daysUntilDue <= 2 ? "warning" : "info",
        title: `Fatura de ${bill.cardName} vence em breve`,
        body: `O vencimento informado está marcado para ${bill.dueDateIso}.`,
        privateTitle: "Você possui um compromisso financeiro próximo",
        privateBody:
          "Uma fatura de cartão está próxima do vencimento. Abra o Code Finance para conferir.",
        href: "/app/cartoes",
        entityRef: bill.id,
      });
    }
  }

  // 3. Budgets
  if (budget && budget.overallLimit !== null) {
    if (budget.overallStatus === "exceeded") {
      events.push({
        dedupeKey: `evt:budget:overall-exceeded:${budget.month}`,
        category: "budgets",
        severity: "critical",
        title: "Orçamento mensal geral ultrapassado",
        body: `Os gastos efetivados em ${budget.month} já superaram o teto mensal definido.`,
        privateTitle: "Seu orçamento mensal merece atenção",
        privateBody:
          "Nance identificou que o teto mensal definido foi ultrapassado.",
        href: "/app/orcamentos",
        entityRef: budget.month,
      });
    } else if (budget.overallStatus === "near-limit") {
      events.push({
        dedupeKey: `evt:budget:overall-near:${budget.month}`,
        category: "budgets",
        severity: "warning",
        title: "Orçamento mensal perto do limite",
        body: `Você já utilizou ${budget.percentUsed ?? 85}% do orçamento geral de ${budget.month}.`,
        privateTitle: "Seu planejamento está se aproximando do limite",
        privateBody:
          "O consumo do mês chegou perto do limite mensal configurado.",
        href: "/app/orcamentos",
        entityRef: budget.month,
      });
    } else if (
      budget.overallStatus === "pace-warning" &&
      budget.projectedOverrun &&
      new Total(budget.projectedOverrun).gte(80)
    ) {
      events.push({
        dedupeKey: `evt:budget:overall-pace:${budget.month}`,
        category: "budgets",
        severity: "warning",
        title: "Ritmo do mês projeta excesso no orçamento",
        body: `Mantendo o ritmo atual em ${budget.month}, os gastos podem superar o limite definido.`,
        privateTitle: "Ritmo mensal merece atenção no orçamento",
        privateBody:
          "Nance observou um ritmo de gastos que pode superar o limite do mês.",
        href: "/app/orcamentos",
        entityRef: budget.month,
      });
    }

    for (const cat of budget.categories.slice(0, 2)) {
      if (cat.status === "exceeded" || cat.status === "near-limit") {
        events.push({
          dedupeKey: `evt:budget:cat:${cat.status}:${budget.month}:${cat.categoryId}`,
          category: "budgets",
          severity: cat.status === "exceeded" ? "warning" : "info",
          title:
            cat.status === "exceeded"
              ? `Limite de ${cat.categoryName} ultrapassado`
              : `${cat.categoryName} perto do limite mensal`,
          body: `A categoria ${cat.categoryName} atingiu ${cat.percentUsed}% do limite configurado para ${budget.month}.`,
          privateTitle: "Uma categoria do seu orçamento merece atenção",
          privateBody:
            "Abra Orçamentos para acompanhar o limite das suas categorias.",
          href: "/app/orcamentos",
          entityRef: cat.categoryId,
        });
      }
    }
  }

  // 4. Goals & planning compatibility
  if (goals) {
    for (const goal of goals.goals) {
      if (goal.status === "COMPLETED" || goal.progressPercent >= 100) {
        events.push({
          dedupeKey: `evt:goal:completed:${goal.id}`,
          category: "goals",
          severity: "positive",
          title: `Meta "${goal.name}" concluída`,
          body: `Você alcançou 100% do objetivo planejado para "${goal.name}".`,
          privateTitle: "Uma meta financeira foi concluída",
          privateBody: "Nance registrou a conclusão de um dos seus objetivos.",
          href: "/app/metas",
          entityRef: goal.id,
        });
      } else if (goal.status === "ACTIVE") {
        if (goal.progressPercent >= 50 && goal.progressPercent < 100) {
          const milestone = goal.progressPercent >= 75 ? 75 : 50;
          events.push({
            dedupeKey: `evt:goal:milestone:${goal.id}:${milestone}`,
            category: "goals",
            severity: "positive",
            title: `Marco de ${milestone}% na meta "${goal.name}"`,
            body: `Seu progresso em "${goal.name}" chegou a ${goal.progressPercent}%.`,
            privateTitle: "Novo marco de progresso nas suas metas",
            privateBody:
              "Uma de suas metas avançou para um novo patamar de conclusão.",
            href: "/app/metas",
            entityRef: goal.id,
          });
        }
        if (
          goal.isOverdue ||
          (goal.monthsRemaining !== null && goal.monthsRemaining <= 1)
        ) {
          events.push({
            dedupeKey: `evt:goal:deadline:${goal.id}:${monthKey}`,
            category: "goals",
            severity: "warning",
            title: goal.isOverdue
              ? `Prazo vencido na meta "${goal.name}"`
              : `Prazo próximo na meta "${goal.name}"`,
            body: goal.isOverdue
              ? `A data-alvo de "${goal.name}" já passou e ainda há saldo pendente.`
              : `A meta "${goal.name}" entra na reta final do prazo definido.`,
            privateTitle: "Prazo de meta financeira requer conferência",
            privateBody:
              "Revise o prazo e os aportes planejados das suas metas no Code Finance.",
            href: "/app/metas",
            entityRef: goal.id,
          });
        }
      }
    }
  }

  if (planning && planning.realisticDeficitRisk) {
    events.push({
      dedupeKey: `evt:planning:deficit:${planning.month}`,
      category: "goals",
      severity: "warning",
      title: "Planejamento mensal indica risco de déficit",
      body: `A projeção realista de gastos somada aos aportes planejados supera a renda observada em ${planning.month}.`,
      privateTitle: "Incompatibilidade detectada no planejamento mensal",
      privateBody:
        "Nance identificou pressão no equilíbrio entre gastos previstos e metas do mês.",
      href: "/app/orcamentos",
      entityRef: planning.month,
    });
  }

  // 5. Synchronization events
  if (sync) {
    if (sync.expiredConnections > 0) {
      events.push({
        dedupeKey: `evt:sync:expired:${sync.dateKey}`,
        category: "sync",
        severity: "critical",
        title: "Conexão bancária com autorização expirada",
        body: `${sync.expiredConnections} ${sync.expiredConnections === 1 ? "conexão precisa" : "conexões precisam"} de renovação de consentimento no Meu Pluggy.`,
        privateTitle: "Uma conexão bancária precisa ser atualizada",
        privateBody:
          "O consentimento de uma instituição expirou. Abra Contas para conferir.",
        href: "/app/contas",
        entityRef: "sync-expired",
      });
    } else if (sync.failedConnections > 0) {
      events.push({
        dedupeKey: `evt:sync:failed:${sync.dateKey}`,
        category: "sync",
        severity: "warning",
        title: "Falha na atualização bancária",
        body: `${sync.failedConnections} ${sync.failedConnections === 1 ? "conexão apresentou" : "conexões apresentaram"} falha na última tentativa de sincronização.`,
        privateTitle: "Atualização bancária requer atenção",
        privateBody:
          "A sincronização periódica encontrou uma falha parcial ou erro temporário.",
        href: "/app/contas",
        entityRef: "sync-failed",
      });
    } else if (sync.staleConnections > 0) {
      events.push({
        dedupeKey: `evt:sync:stale:${sync.dateKey}`,
        category: "sync",
        severity: "info",
        title: "Dados bancários sem atualização recente",
        body: `${sync.staleConnections} ${sync.staleConnections === 1 ? "conexão está" : "conexões estão"} sem atualização recente da instituição.`,
        privateTitle: "Conexão bancária desatualizada",
        privateBody:
          "Os dados de uma instituição não foram atualizados recentemente na origem.",
        href: "/app/contas",
        entityRef: "sync-stale",
      });
    } else if (sync.succeededConnections > 0) {
      events.push({
        dedupeKey: `evt:sync:success:${sync.dateKey}`,
        category: "sync",
        severity: "positive",
        title: "Sincronização diária concluída",
        body: `${sync.succeededConnections} ${sync.succeededConnections === 1 ? "conexão atualizada" : "conexões atualizadas"} com sucesso.`,
        privateTitle: "Sincronização concluída no Code Finance",
        privateBody:
          "Seus dados financeiros foram importados na janela diária.",
        href: "/app/contas",
        entityRef: "sync-success",
      });
    }
  }

  // 6. Material financial intelligence change
  if (
    monthlyExpenseChangePercent !== null &&
    Math.abs(monthlyExpenseChangePercent) >= 20
  ) {
    const up = monthlyExpenseChangePercent > 0;
    events.push({
      dedupeKey: `evt:intel:expense-shift:${monthKey}:${up ? "up" : "down"}`,
      category: "intelligence",
      severity: up ? "warning" : "positive",
      title: up
        ? "Aumento relevante nas despesas do período"
        : "Redução relevante nas despesas do período",
      body: `Nance observou variação de ${up ? "+" : ""}${Math.round(monthlyExpenseChangePercent)}% nas despesas comparáveis do período.`,
      privateTitle: "Nance observou uma mudança relevante nos seus indicadores",
      privateBody:
        "Abra Inteligência financeira para acompanhar a variação do período.",
      href: "/app/insights",
      entityRef: monthKey,
    });
  }

  return events;
}
