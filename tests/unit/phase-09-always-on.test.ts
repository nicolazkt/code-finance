import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { FinancialRecordWithOriginal } from "@/domain/finance/cash-flow.mts";
import {
  evaluateFinancialEvents,
  isWithinQuietHours,
  resolvePushCopy,
  sanitizeNotificationHref,
  validatePushEndpoint,
} from "@/domain/finance/notifications.mts";
import {
  analyzeSubscriptions,
  buildSubscriptionInsights,
  type SubscriptionMovementMeta,
} from "@/domain/finance/subscriptions.mts";
import { verifyCronSecret } from "@/server/data/auto-sync.mts";

function day(iso: string) {
  return new Date(`${iso}T00:00:00Z`);
}

function makeTx(
  id: string,
  iso: string,
  amount: string,
  opts: {
    accountId?: string;
    accountType?: "BANK" | "CREDIT";
    classification?: FinancialRecordWithOriginal["classification"];
    category?: string;
    original?: FinancialRecordWithOriginal | null;
  } = {},
): FinancialRecordWithOriginal {
  return {
    id,
    accountId: opts.accountId ?? "card-1",
    accountType: opts.accountType ?? "CREDIT",
    movementDate: day(iso),
    amount,
    currency: "BRL",
    status: "POSTED",
    classification: opts.classification ?? "EXPENSE",
    category: opts.category ?? "Assinaturas",
    categoryId: null,
    categoryReason: null,
    operationType: null,
    transfer: false,
    original: opts.original ?? null,
  };
}

function makeMeta(
  description: string,
  opts: Partial<SubscriptionMovementMeta> = {},
): SubscriptionMovementMeta {
  return {
    description,
    merchantName: null,
    originalCategory: null,
    accountName: opts.accountName ?? "Cartão Principal",
    accountType: opts.accountType ?? "CREDIT",
    institution: opts.institution ?? "Banco Aurora",
    connectionId: opts.connectionId ?? "conn-1",
    connectionAvailable: opts.connectionAvailable ?? true,
    installmentNumber: opts.installmentNumber ?? null,
    totalInstallments: opts.totalInstallments ?? null,
    billId: opts.billId ?? null,
  };
}

describe("Fase 09 — Autenticação CRON_SECRET", () => {
  it("valida Bearer token em tempo constante e rejeita segredos curtos ou inválidos", () => {
    const secret = "cron-secret-with-at-least-32-chars-0123456789";
    expect(verifyCronSecret(`Bearer ${secret}`, secret)).toBe(true);
    expect(verifyCronSecret(`Bearer ${secret}x`, secret)).toBe(false);
    expect(verifyCronSecret(secret, secret)).toBe(false);
    expect(verifyCronSecret(null, secret)).toBe(false);
    expect(verifyCronSecret("Bearer short", "short")).toBe(false);
  });
});

describe("Fase 09 — Motor de Assinaturas e Recorrências", () => {
  it("identifica assinaturas mensais, mudança de preço, mudança de cartão, cobrança duplicada e serviço desconhecido por padrão histórico", () => {
    const rows: FinancialRecordWithOriginal[] = [
      // Spotify mensal com aumento de preço (21.90 -> 21.90 -> 27.90)
      makeTx("sp-1", "2026-10-10", "21.90"),
      makeTx("sp-2", "2026-11-10", "21.90"),
      makeTx("sp-3", "2026-12-10", "27.90"),
      // Netflix com mudança de cartão (card-1 -> card-2) e possível cobrança repetida em 2 dias
      makeTx("nf-1", "2026-10-05", "55.90", { accountId: "card-1" }),
      makeTx("nf-2", "2026-11-05", "55.90", { accountId: "card-2" }),
      makeTx("nf-3", "2026-12-05", "55.90", { accountId: "card-2" }),
      makeTx("nf-dup", "2026-12-07", "55.90", { accountId: "card-2" }),
      // Serviço desconhecido (Academia Bairro) detectado puramente por padrão regular mensal
      makeTx("ac-1", "2026-10-03", "119.00", { category: "Saúde" }),
      makeTx("ac-2", "2026-11-03", "119.00", { category: "Saúde" }),
      makeTx("ac-3", "2026-12-03", "119.00", { category: "Saúde" }),
      // OpenAI visto 1 vez em valor alto -> "OpenAI" (NUNCA presumir "ChatGPT Plus"!) como possível anual
      makeTx("oa-1", "2026-11-20", "220.00"),
    ];

    const meta = new Map<string, SubscriptionMovementMeta>([
      ["sp-1", makeMeta("COMPRA CARTAO SPOTIFY 10/10")],
      ["sp-2", makeMeta("SPOTIFY BRASIL")],
      ["sp-3", makeMeta("SPOTIFY BRASIL")],
      ["nf-1", makeMeta("NETFLIX.COM", { accountName: "Cartão Antigo" })],
      ["nf-2", makeMeta("NETFLIX.COM", { accountName: "Cartão Novo" })],
      ["nf-3", makeMeta("NETFLIX.COM", { accountName: "Cartão Novo" })],
      ["nf-dup", makeMeta("NETFLIX.COM", { accountName: "Cartão Novo" })],
      ["ac-1", makeMeta("ACADEMIA BAIRRO LTDA")],
      ["ac-2", makeMeta("ACADEMIA BAIRRO LTDA")],
      ["ac-3", makeMeta("ACADEMIA BAIRRO LTDA")],
      ["oa-1", makeMeta("OPENAI *SUBSCRIPTION")],
    ]);

    const result = analyzeSubscriptions({
      rows,
      metadata: meta,
      cardAccountsWithUpcomingBill: new Set(["card-1"]),
      now: new Date("2026-12-13T15:00:00Z"),
    });

    const spotify = result.active.find((s) => s.brandKey === "spotify")!;
    expect(spotify).toBeDefined();
    expect(spotify.cadence).toBe("monthly");
    expect(spotify.priceChange).not.toBeNull();
    expect(spotify.priceChange?.direction).toBe("increase");
    expect(spotify.priceChange?.previous).toBe("21.90");
    expect(spotify.priceChange?.current).toBe("27.90");

    const netflix = result.active.find((s) => s.brandKey === "netflix")!;
    expect(netflix).toBeDefined();
    expect(netflix.cardChangeDetected).toBe(true);
    expect(netflix.previousAccountName).toBe("Cartão Antigo");
    expect(netflix.possibleDuplicate).toBe(true);

    const gym = result.active.find((s) =>
      s.displayName.toLowerCase().includes("academia"),
    );
    expect(gym).toBeDefined();
    expect(gym?.confidence).toBe("high");

    const openai = result.possible.find((s) => s.brandKey === "openai");
    expect(openai).toBeDefined();
    expect(openai?.displayName).toBe("OpenAI");
    expect(openai?.displayName).not.toContain("Plus");
    expect(openai?.cadence).toBe("annual");
    expect(openai?.cadenceConfirmed).toBe(false);

    // Próximas cobranças distinguem cartão já faturado (evita dupla contagem!)
    const spUpcoming = result.upcomingCharges.find(
      (u) => u.signature === spotify.signature,
    );
    expect(spUpcoming?.alreadyBilledOnCard).toBe(true);

    // Insights do Nance geram alertas sem afirmar fraude nem inutilização
    const insights = buildSubscriptionInsights(result, "2000.00");
    expect(insights.some((i) => i.key.startsWith("sub-price:"))).toBe(true);
    expect(insights.some((i) => i.key.startsWith("sub-dup:"))).toBe(true);
    expect(insights.some((i) => i.key.startsWith("sub-card:"))).toBe(true);
    for (const ins of insights) {
      expect(ins.reason.toLowerCase()).not.toContain("fraude");
      expect(ins.reason.toLowerCase()).not.toContain("deixou de usar");
    }
  });

  it("separa parcelas temporárias, rejeita supermercado/restaurante frequente, abate estornos e preserva decisões manuais", () => {
    const refundedCharge = makeTx("ref-orig", "2026-12-01", "89.90");
    const rows: FinancialRecordWithOriginal[] = [
      // Compra parcelada (3/6) -> vai para installments, NUNCA assinatura permanente!
      makeTx("inst-1", "2026-10-12", "200.00"),
      makeTx("inst-2", "2026-11-12", "200.00"),
      makeTx("inst-3", "2026-12-12", "200.00"),
      // Supermercado frequente com valores variados -> NÃO é assinatura!
      makeTx("mkt-1", "2026-10-08", "185.40", { category: "Supermercado" }),
      makeTx("mkt-2", "2026-11-09", "242.10", { category: "Supermercado" }),
      makeTx("mkt-3", "2026-12-08", "139.80", { category: "Supermercado" }),
      // Cobrança totalmente estornada -> NÃO aparece como assinatura ativa!
      refundedCharge,
      makeTx("ref-rev", "2026-12-02", "-89.90", {
        classification: "REVERSAL",
        original: refundedCharge,
      }),
      // Assinatura anual confirmada (2 anos) com override manual de nome
      makeTx("an-1", "2025-11-15", "169.00"),
      makeTx("an-2", "2026-11-15", "169.00"),
    ];

    const meta = new Map<string, SubscriptionMovementMeta>([
      [
        "inst-1",
        makeMeta("LOJA NOTEBOOK", {
          installmentNumber: 1,
          totalInstallments: 6,
        }),
      ],
      [
        "inst-2",
        makeMeta("LOJA NOTEBOOK", {
          installmentNumber: 2,
          totalInstallments: 6,
        }),
      ],
      [
        "inst-3",
        makeMeta("LOJA NOTEBOOK", {
          installmentNumber: 3,
          totalInstallments: 6,
        }),
      ],
      ["mkt-1", makeMeta("SUPERMERCADO CENTRAL")],
      ["mkt-2", makeMeta("SUPERMERCADO CENTRAL")],
      ["mkt-3", makeMeta("SUPERMERCADO CENTRAL")],
      ["ref-orig", makeMeta("ADOBE CREATIVE")],
      ["ref-rev", makeMeta("ESTORNO ADOBE")],
      ["an-1", makeMeta("AMAZON PRIME")],
      ["an-2", makeMeta("AMAZON PRIME")],
    ]);

    const result = analyzeSubscriptions({
      rows,
      metadata: meta,
      overrides: [
        {
          signature: "sub:amazon-prime|BRL|main",
          customName: "Prime Anual Família",
          categoryKind: "digital_subscription",
          cadenceOverride: "annual",
          statusOverride: "confirmed",
          note: "Renovação anual em novembro",
        },
      ],
      now: new Date("2026-12-13T15:00:00Z"),
    });

    expect(result.installments).toHaveLength(1);
    expect(result.installments[0].remainingInstallments).toBe(3);
    expect(result.active.some((s) => s.displayName.includes("Notebook"))).toBe(
      false,
    );
    expect(
      result.active.some((s) => s.displayName.includes("Supermercado")),
    ).toBe(false);
    expect(result.active.some((s) => s.brandKey === "adobe")).toBe(false);
    expect(result.possible.some((s) => s.brandKey === "adobe")).toBe(false);

    const prime = result.active.find((s) => s.brandKey === "amazon-prime")!;
    expect(prime).toBeDefined();
    expect(prime.displayName).toBe("Prime Anual Família");
    expect(prime.cadence).toBe("annual");
    expect(prime.state).toBe("confirmed");
    expect(Number(prime.monthlyEquivalent)).toBeCloseTo(169 / 12, 1);
  });

  it("não declara assinatura cancelada automaticamente quando a conexão está indisponível", () => {
    const rows = [
      makeTx("old-1", "2026-07-05", "39.90"),
      makeTx("old-2", "2026-08-05", "39.90"),
      makeTx("old-3", "2026-09-05", "39.90"),
    ];
    const meta = new Map<string, SubscriptionMovementMeta>([
      ["old-1", makeMeta("DISNEY PLUS", { connectionAvailable: false })],
      ["old-2", makeMeta("DISNEY PLUS", { connectionAvailable: false })],
      ["old-3", makeMeta("DISNEY PLUS", { connectionAvailable: false })],
    ]);

    const result = analyzeSubscriptions({
      rows,
      metadata: meta,
      now: new Date("2026-12-13T15:00:00Z"),
    });

    const disney = result.active.find((s) => s.brandKey === "disney");
    expect(disney).toBeDefined();
    expect(disney?.state).toBe("not_yet_observed");
  });
});

describe("Fase 09 — Notificações, privacidade, horário silencioso, SSRF Web Push e SW seguro", () => {
  it("respeita horário silencioso em America/Sao_Paulo, privacidade na tela bloqueada e bloqueia SSRF/redirects externos", () => {
    // 2026-12-13T02:30:00Z = 23:30 BRT (dentro de 22h-08h)
    expect(
      isWithinQuietHours(new Date("2026-12-13T02:30:00Z"), true, 22, 8),
    ).toBe(true);
    // 2026-12-13T15:00:00Z = 12:00 BRT (fora de 22h-08h)
    expect(
      isWithinQuietHours(new Date("2026-12-13T15:00:00Z"), true, 22, 8),
    ).toBe(false);

    const copyPrivate = resolvePushCopy(
      {
        title: "Fatura de R$ 2.340,00 vence amanhã",
        body: "Cartão Nubank vence em 14/12",
        privateTitle: "Você possui um compromisso financeiro próximo",
        privateBody: "Abra o Code Finance para conferir.",
        href: "/app/cartoes",
      },
      { detailedPushAllowed: false, valuesHidden: false },
    );
    expect(copyPrivate.title).not.toContain("2.340");
    expect(copyPrivate.body).not.toContain("Nubank");

    // Mesmo com detailedPushAllowed=true, valuesHidden=true força texto genérico!
    const copyHidden = resolvePushCopy(
      {
        title: "Fatura de R$ 2.340,00 vence amanhã",
        body: "Cartão Nubank",
        privateTitle: "Compromisso próximo",
        privateBody: "Abra o Code Finance.",
        href: "/app/cartoes",
      },
      { detailedPushAllowed: true, valuesHidden: true },
    );
    expect(copyHidden.title).toBe("Compromisso próximo");

    // Links arbitrários bloqueados
    expect(sanitizeNotificationHref("https://evil.example/phish")).toBe(
      "/app/notificacoes",
    );
    expect(sanitizeNotificationHref("//evil.example")).toBe(
      "/app/notificacoes",
    );
    expect(sanitizeNotificationHref("/app/assinaturas")).toBe(
      "/app/assinaturas",
    );

    // Proteção contra SSRF em Web Push endpoints
    expect(
      validatePushEndpoint("https://fcm.googleapis.com/fcm/send/abc123").ok,
    ).toBe(true);
    expect(validatePushEndpoint("https://web.push.apple.com/QABCD123").ok).toBe(
      true,
    );
    expect(validatePushEndpoint("http://fcm.googleapis.com/send").ok).toBe(
      false,
    );
    expect(validatePushEndpoint("https://127.0.0.1/push").ok).toBe(false);
    expect(validatePushEndpoint("https://169.254.169.254/latest").ok).toBe(
      false,
    );
    expect(validatePushEndpoint("https://192.168.0.10/push").ok).toBe(false);
    expect(validatePushEndpoint("https://attacker.example/hook").ok).toBe(
      false,
    );
    expect(
      validatePushEndpoint("https://user:pass@fcm.googleapis.com/send").ok,
    ).toBe(false);
  });

  it("gera chaves de deduplicação estáveis nos eventos financeiros e mantém Service Worker sem cache de rotas privadas", () => {
    const events1 = evaluateFinancialEvents({
      referenceDate: "2026-12-13",
      upcomingBills: [
        {
          id: "bill-1",
          cardName: "Aurora Platinum",
          dueDateIso: "2026-12-15",
          daysUntilDue: 2,
        },
      ],
      sync: {
        expiredConnections: 1,
        failedConnections: 0,
        staleConnections: 0,
        succeededConnections: 0,
        dateKey: "2026-12-13",
      },
    });
    const events2 = evaluateFinancialEvents({
      referenceDate: "2026-12-13",
      upcomingBills: [
        {
          id: "bill-1",
          cardName: "Aurora Platinum",
          dueDateIso: "2026-12-15",
          daysUntilDue: 2,
        },
      ],
      sync: {
        expiredConnections: 1,
        failedConnections: 0,
        staleConnections: 0,
        succeededConnections: 0,
        dateKey: "2026-12-13",
      },
    });
    expect(events1.map((e) => e.dedupeKey)).toEqual(
      events2.map((e) => e.dedupeKey),
    );
    expect(events1.every((e) => e.href.startsWith("/app"))).toBe(true);

    // Audita política estrita do Service Worker
    const sw = fs.readFileSync(
      path.join(process.cwd(), "public", "sw.js"),
      "utf8",
    );
    expect(sw).toContain("CODEFINANCE_CLEAR_PRIVATE");
    expect(sw).toContain('url.pathname.startsWith("/api/")');
    expect(sw).toContain('url.pathname.startsWith("/app")');
    expect(sw).toContain('caches.match("/offline")');
    expect(sw).toContain("isSafeInternalAppUrl");
  });
});
