import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import * as webpush from "web-push";
import { describe, expect, it } from "vitest";
import type { FinancialRecordWithOriginal } from "@/domain/finance/cash-flow.mts";
import { experienceRange } from "@/domain/finance/experience-analytics.mts";
import { summarizeIntelligence } from "@/domain/finance/experience-intelligence-summary.mts";
import {
  evaluateFinancialEvents,
  isWithinQuietHours,
  resolvePushCopy,
  sanitizeNotificationHref,
  validatePushEndpoint,
  validatePushSubscriptionKeys,
} from "@/domain/finance/notifications.mts";
import {
  analyzeSubscriptions,
  buildSubscriptionInsights,
  type SubscriptionMovementMeta,
} from "@/domain/finance/subscriptions.mts";
import { estimateNetWealth } from "@/domain/finance/wealth.mts";
import {
  orderConnectionsFairly,
  verifyCronSecret,
} from "@/server/data/auto-sync.mts";
import {
  opaqueNotificationTag,
  readVapidConfig,
} from "@/server/notifications/web-push.mts";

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
    accountCoverageThrough: opts.accountCoverageThrough ?? null,
    installmentNumber: opts.installmentNumber ?? null,
    totalInstallments: opts.totalInstallments ?? null,
    billId: opts.billId ?? null,
  };
}

describe("Fase 09 — Autenticação CRON_SECRET, VAPID P-256 e round-robin justo", () => {
  it("valida Bearer token em tempo constante e rejeita segredos curtos ou inválidos", () => {
    const secret = "cron-secret-with-at-least-32-chars-0123456789";
    expect(verifyCronSecret(`Bearer ${secret}`, secret)).toBe(true);
    expect(verifyCronSecret(`Bearer ${secret}x`, secret)).toBe(false);
    expect(verifyCronSecret(secret, secret)).toBe(false);
    expect(verifyCronSecret(null, secret)).toBe(false);
    expect(verifyCronSecret("Bearer short", "short")).toBe(false);
  });

  it("valida formato e correspondência criptográfica do par VAPID P-256 e VAPID_SUBJECT", () => {
    const pairA = webpush.generateVAPIDKeys();
    const pairB = webpush.generateVAPIDKeys();

    expect(
      readVapidConfig({
        VAPID_PUBLIC_KEY: pairA.publicKey,
        VAPID_PRIVATE_KEY: pairA.privateKey,
        VAPID_SUBJECT: "mailto:owner@codefable.dev",
      }),
    ).toEqual({
      publicKey: pairA.publicKey,
      privateKey: pairA.privateKey,
      subject: "mailto:owner@codefable.dev",
    });

    // Par trocado (chave pública não corresponde à privada) -> rejeitado!
    expect(
      readVapidConfig({
        VAPID_PUBLIC_KEY: pairA.publicKey,
        VAPID_PRIVATE_KEY: pairB.privateKey,
        VAPID_SUBJECT: "mailto:owner@codefable.dev",
      }),
    ).toBeNull();

    // Subject ausente ou inválido -> rejeitado!
    expect(
      readVapidConfig({
        VAPID_PUBLIC_KEY: pairA.publicKey,
        VAPID_PRIVATE_KEY: pairA.privateKey,
      }),
    ).toBeNull();
    expect(
      readVapidConfig({
        VAPID_PUBLIC_KEY: pairA.publicKey,
        VAPID_PRIVATE_KEY: pairA.privateKey,
        VAPID_SUBJECT: "https://localhost/app",
      }),
    ).toBeNull();
  });

  it("rotaciona conexões em round-robin justo para evitar starvation", () => {
    const conns = [{ id: "c1" }, { id: "c2" }, { id: "c3" }];
    expect(orderConnectionsFairly(conns, null).map((c) => c.id)).toEqual([
      "c1",
      "c2",
      "c3",
    ]);
    expect(orderConnectionsFairly(conns, "c1").map((c) => c.id)).toEqual([
      "c2",
      "c3",
      "c1",
    ]);
    expect(orderConnectionsFairly(conns, "c2").map((c) => c.id)).toEqual([
      "c3",
      "c1",
      "c2",
    ]);
    expect(orderConnectionsFairly(conns, "c3").map((c) => c.id)).toEqual([
      "c1",
      "c2",
      "c3",
    ]);
  });
});

describe("Fase 09 — Motor de Assinaturas e Recorrências", () => {
  it("identifica assinaturas mensais, mudança de preço, mudança de cartão, cobrança duplicada e serviço desconhecido sem inferir anual por valor alto", () => {
    const rows: FinancialRecordWithOriginal[] = [
      // Spotify mensal com aumento de preço (21.90 -> 21.90 -> 27.90)
      makeTx("sp-1", "2026-10-10", "21.90"),
      makeTx("sp-2", "2026-11-10", "21.90"),
      makeTx("sp-3", "2026-12-10", "27.90"),
      // Netflix com mudança sequencial de cartão (card-1 -> card-2) e duplicidade em 2 dias no mesmo cartão
      makeTx("nf-1", "2026-10-05", "55.90", { accountId: "card-1" }),
      makeTx("nf-2", "2026-11-05", "55.90", { accountId: "card-2" }),
      makeTx("nf-3", "2026-12-05", "55.90", { accountId: "card-2" }),
      makeTx("nf-dup", "2026-12-07", "55.90", { accountId: "card-2" }),
      // Serviço desconhecido (Academia Bairro) detectado puramente por padrão regular mensal
      makeTx("ac-1", "2026-10-03", "119.00", { category: "Saúde" }),
      makeTx("ac-2", "2026-11-03", "119.00", { category: "Saúde" }),
      makeTx("ac-3", "2026-12-03", "119.00", { category: "Saúde" }),
      // OpenAI visto 1 vez em valor alto -> "OpenAI" (NUNCA presumir "ChatGPT Plus" nem inferir anual só pelo valor!)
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
    // NÃO inferir periodicidade anual apenas porque o valor é alto (R$ 220)!
    expect(openai?.cadence).toBe("monthly");
    expect(openai?.cadenceConfirmed).toBe(false);

    const spUpcoming = result.upcomingCharges.find(
      (u) => u.signature === spotify.signature,
    );
    expect(spUpcoming?.alreadyBilledOnCard).toBe(true);

    const insights = buildSubscriptionInsights(result, "2000.00");
    expect(insights.some((i) => i.key.startsWith("sub-price:"))).toBe(true);
    expect(insights.some((i) => i.key.startsWith("sub-dup:"))).toBe(true);
    expect(insights.some((i) => i.key.startsWith("sub-card:"))).toBe(true);
    for (const ins of insights) {
      expect(ins.reason.toLowerCase()).not.toContain("fraude");
      expect(ins.reason.toLowerCase()).not.toContain("deixou de usar");
    }
  });

  it("separa assinaturas concorrentes do mesmo fornecedor em cartões diferentes, reconhece semanal legítima sem marcar duplicidade e respeita cobertura do histórico", () => {
    const rows: FinancialRecordWithOriginal[] = [
      // Duas assinaturas independentes da Apple em cartões diferentes nos mesmos meses
      makeTx("ap-a1", "2026-10-04", "49.90", { accountId: "card-a" }),
      makeTx("ap-a2", "2026-11-04", "49.90", { accountId: "card-a" }),
      makeTx("ap-a3", "2026-12-04", "49.90", { accountId: "card-a" }),
      makeTx("ap-b1", "2026-10-06", "49.90", { accountId: "card-b" }),
      makeTx("ap-b2", "2026-11-06", "49.90", { accountId: "card-b" }),
      makeTx("ap-b3", "2026-12-06", "49.90", { accountId: "card-b" }),
      // Cobrança semanal legítima (7 em 7 dias) -> NUNCA marcar como duplicada!
      makeTx("wk-1", "2026-11-15", "29.00", { accountId: "card-a" }),
      makeTx("wk-2", "2026-11-22", "29.00", { accountId: "card-a" }),
      makeTx("wk-3", "2026-11-29", "29.00", { accountId: "card-a" }),
      makeTx("wk-4", "2026-12-06", "29.00", { accountId: "card-a" }),
      // Assinatura cujo checkpoint só cobre até 2026-10-12 -> NÃO marcar atrasada nem encerrada!
      makeTx("cov-1", "2026-08-10", "39.90", { accountId: "card-old" }),
      makeTx("cov-2", "2026-09-10", "39.90", { accountId: "card-old" }),
      makeTx("cov-3", "2026-10-10", "39.90", { accountId: "card-old" }),
      // Dois gastos avulsos ~6 meses de distância em fornecedor desconhecido com variação -> NÃO é assinatura semestral!
      makeTx("rand-1", "2026-05-10", "-150.00", {
        accountId: "bank-1",
        accountType: "BANK",
      }),
      makeTx("rand-2", "2026-11-18", "-168.00", {
        accountId: "bank-1",
        accountType: "BANK",
      }),
    ];

    const meta = new Map<string, SubscriptionMovementMeta>([
      ["ap-a1", makeMeta("APPLE.COM/BILL", { accountName: "Cartão A" })],
      ["ap-a2", makeMeta("APPLE.COM/BILL", { accountName: "Cartão A" })],
      ["ap-a3", makeMeta("APPLE.COM/BILL", { accountName: "Cartão A" })],
      ["ap-b1", makeMeta("APPLE.COM/BILL", { accountName: "Cartão B" })],
      ["ap-b2", makeMeta("APPLE.COM/BILL", { accountName: "Cartão B" })],
      ["ap-b3", makeMeta("APPLE.COM/BILL", { accountName: "Cartão B" })],
      ["wk-1", makeMeta("CLUBE REVISTA SEMANAL", { accountName: "Cartão A" })],
      ["wk-2", makeMeta("CLUBE REVISTA SEMANAL", { accountName: "Cartão A" })],
      ["wk-3", makeMeta("CLUBE REVISTA SEMANAL", { accountName: "Cartão A" })],
      ["wk-4", makeMeta("CLUBE REVISTA SEMANAL", { accountName: "Cartão A" })],
      [
        "cov-1",
        makeMeta("DISNEY PLUS", {
          accountName: "Cartão Sem Cobertura Recente",
          accountCoverageThrough: "2026-10-12",
        }),
      ],
      [
        "cov-2",
        makeMeta("DISNEY PLUS", {
          accountName: "Cartão Sem Cobertura Recente",
          accountCoverageThrough: "2026-10-12",
        }),
      ],
      [
        "cov-3",
        makeMeta("DISNEY PLUS", {
          accountName: "Cartão Sem Cobertura Recente",
          accountCoverageThrough: "2026-10-12",
        }),
      ],
      ["rand-1", makeMeta("SERVICO AVULSO XYZ", { accountType: "BANK" })],
      ["rand-2", makeMeta("SERVICO AVULSO XYZ", { accountType: "BANK" })],
    ]);

    const result = analyzeSubscriptions({
      rows,
      metadata: meta,
      now: new Date("2026-12-13T15:00:00Z"),
    });

    const apples = result.active.filter((s) => s.brandKey === "apple");
    expect(apples).toHaveLength(2);
    expect(apples.every((a) => !a.possibleDuplicate)).toBe(true);

    const weekly = result.active.find((s) =>
      s.displayName.toLowerCase().includes("semanal"),
    );
    expect(weekly).toBeDefined();
    expect(weekly?.cadence).toBe("weekly");
    expect(weekly?.possibleDuplicate).toBe(false);
    expect(weekly?.chargeCount).toBe(4);

    // Cobertura só vai até 2026-10-12 -> Disney+ NÃO deve ser declarada encerrada nem atrasada!
    const disney = result.active.find((s) => s.brandKey === "disney");
    expect(disney).toBeDefined();
    expect(disney?.state).toBe("detected");

    // 2 cobranças semestrais avulsas com variação em fornecedor desconhecido -> rejeitadas
    expect(
      [...result.active, ...result.possible].some((s) =>
        s.displayName.toLowerCase().includes("avulso"),
      ),
    ).toBe(false);
  });

  it("separa parcelas, abate estornos, preserva override mesmo após aumento de faixa de preço e integra com previsões sem dupla contagem", () => {
    const refundedCharge = makeTx("ref-orig", "2026-12-01", "89.90");
    const rows: FinancialRecordWithOriginal[] = [
      makeTx("inst-1", "2026-10-12", "200.00"),
      makeTx("inst-2", "2026-11-12", "200.00"),
      makeTx("inst-3", "2026-12-12", "200.00"),
      makeTx("mkt-1", "2026-10-08", "185.40", { category: "Supermercado" }),
      makeTx("mkt-2", "2026-11-09", "242.10", { category: "Supermercado" }),
      makeTx("mkt-3", "2026-12-08", "139.80", { category: "Supermercado" }),
      refundedCharge,
      makeTx("ref-rev", "2026-12-02", "-89.90", {
        classification: "REVERSAL",
        original: refundedCharge,
      }),
      // Assinatura anual com override salvo em assinatura legada "t3" após preço subir para t4
      makeTx("an-1", "2025-11-15", "-120.00", {
        accountId: "bank-1",
        accountType: "BANK",
      }),
      makeTx("an-2", "2026-11-15", "-180.00", {
        accountId: "bank-1",
        accountType: "BANK",
      }),
      // Mensal em conta bancária que vence em 10 dias -> entra em desembolso de 30 dias
      makeTx("sub-bank-1", "2026-10-22", "-100.00", {
        accountId: "bank-1",
        accountType: "BANK",
      }),
      makeTx("sub-bank-2", "2026-11-22", "-100.00", {
        accountId: "bank-1",
        accountType: "BANK",
      }),
      // Mensal encerrada pelo usuário -> NÃO entra em recorrências nem previsão!
      makeTx("end-1", "2026-10-18", "-80.00", {
        accountId: "bank-1",
        accountType: "BANK",
      }),
      makeTx("end-2", "2026-11-18", "-80.00", {
        accountId: "bank-1",
        accountType: "BANK",
      }),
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
      ["an-1", makeMeta("AMAZON PRIME", { accountType: "BANK" })],
      ["an-2", makeMeta("AMAZON PRIME", { accountType: "BANK" })],
      ["sub-bank-1", makeMeta("VIVO FIBRA", { accountType: "BANK" })],
      ["sub-bank-2", makeMeta("VIVO FIBRA", { accountType: "BANK" })],
      ["end-1", makeMeta("SPOTIFY", { accountType: "BANK" })],
      ["end-2", makeMeta("SPOTIFY", { accountType: "BANK" })],
    ]);

    const now = new Date("2026-12-13T15:00:00Z");
    const result = analyzeSubscriptions({
      rows,
      metadata: meta,
      overrides: [
        {
          // Override legado em faixa t3 continua funcionando após subir de faixa!
          signature: "sub:amazon-prime|BRL|t3",
          customName: "Prime Anual Família",
          categoryKind: "digital_subscription",
          cadenceOverride: "annual",
          statusOverride: "confirmed",
          note: "Renovação anual em novembro",
        },
        {
          signature: "sub:spotify|BRL|main",
          customName: null,
          categoryKind: null,
          cadenceOverride: null,
          statusOverride: "ended",
          note: "Cancelado localmente",
        },
      ],
      now,
    });

    expect(result.installments).toHaveLength(1);
    expect(result.installments[0].remainingInstallments).toBe(3);
    expect(result.active.some((s) => s.brandKey === "adobe")).toBe(false);
    expect(result.active.some((s) => s.brandKey === "spotify")).toBe(false);

    const prime = result.active.find((s) => s.brandKey === "amazon-prime")!;
    expect(prime).toBeDefined();
    expect(prime.displayName).toBe("Prime Anual Família");
    expect(prime.cadence).toBe("annual");
    expect(Number(prime.monthlyEquivalent)).toBeCloseTo(180 / 12, 1);

    // Integração com summarizeIntelligence:
    // - recurringMonthly usa o equivalente mensalizado (100 Vivo + 15 Prime = 115, sem Spotify encerrado!)
    // - obligationsForecast usa desembolsos reais nos próximos 30 dias (APENAS 100 da Vivo; Prime anual só vence em nov/2027!)
    const intel = summarizeIntelligence({
      flow: {
        rows: [
          ...rows,
          makeTx("inc-1", "2026-10-01", "4000.00", {
            accountId: "bank-1",
            accountType: "BANK",
            classification: "INCOME",
            category: "Salário",
          }),
          makeTx("inc-2", "2026-11-01", "4000.00", {
            accountId: "bank-1",
            accountType: "BANK",
            classification: "INCOME",
            category: "Salário",
          }),
        ],
        metadata: new Map(),
      },
      connections: [],
      obligations: [],
      bills: [],
      observations: [],
      preferences: null,
      subscriptions: result,
      range: experienceRange({}, now),
      now,
      healthTarget: 3,
    });

    expect(Number(intel.expenseEstimate.recurringMonthly)).toBeCloseTo(115, 1);
    // Desembolso projetado nos próximos 30 dias inclui Vivo (100) e NÃO soma Prime anual nem Spotify encerrado!
    expect(
      intel.obligationsForecast.items.some((i) =>
        i.label.toLowerCase().includes("telefonia"),
      ),
    ).toBe(true);
    expect(
      intel.obligationsForecast.items.some((i) =>
        i.label.toLowerCase().includes("prime"),
      ),
    ).toBe(false);
    expect(
      intel.obligationsForecast.items.some((i) =>
        i.label.toLowerCase().includes("spotify"),
      ),
    ).toBe(false);
  });

  it("evita dupla contagem em estimateNetWealth.assetsTotal quando saldo bancário já inclui investimentos", () => {
    const res = estimateNetWealth(
      [
        {
          connectionId: "conn-1",
          currency: "BRL",
          amount: "10000.00",
          date: day("2026-12-13"),
          treatment: "INCLUDES",
        },
      ],
      [
        {
          connectionId: "conn-1",
          currency: "BRL",
          amount: "4000.00",
          date: day("2026-12-13"),
        },
      ],
      [],
    );
    expect(res.ambiguousConnections).toBe(0);
    expect(res.foldedPositions).toBe(1);
    expect(res.assetsTotal).toBe("10000");
    expect(res.value).toBe("10000");
  });
});

describe("Fase 09 — Notificações, qualidade de alertas, privacidade, Web Push e SW seguro", () => {
  it("valida chaves criptográficas p256dh/auth, ofusca tag push, bloqueia traversal em URLs e valida SSRF", () => {
    const validP256dh = Buffer.concat([
      Buffer.from([0x04]),
      randomBytes(64),
    ]).toString("base64url");
    const validAuth = randomBytes(16).toString("base64url");
    expect(
      validatePushSubscriptionKeys({ p256dh: validP256dh, auth: validAuth }).ok,
    ).toBe(true);
    expect(
      validatePushSubscriptionKeys({ p256dh: "short-invalid", auth: validAuth })
        .ok,
    ).toBe(false);
    expect(
      validatePushSubscriptionKeys({ p256dh: validP256dh, auth: "short" }).ok,
    ).toBe(false);

    // Tag opaca nunca vaza fornecedor ou data
    const tag = opaqueNotificationTag(
      "evt:sub:price:sub:spotify|BRL|main:2026-12-10",
    );
    expect(tag).toMatch(/^cf-[a-f0-9]{16}$/);
    expect(tag).not.toContain("spotify");
    expect(tag).not.toContain("2026");

    // Horário silencioso
    expect(
      isWithinQuietHours(new Date("2026-12-13T02:30:00Z"), true, 22, 8),
    ).toBe(true);
    expect(
      isWithinQuietHours(new Date("2026-12-13T12:30:00Z"), true, 22, 8),
    ).toBe(false);

    // Privacidade padrão e hidden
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

    // Sanitização de URL por origem e pathname efetivo (bloqueia traversal /app/../login e \)
    expect(sanitizeNotificationHref("https://evil.example/app")).toBe(
      "/app/notificacoes",
    );
    expect(sanitizeNotificationHref("//evil.example/app")).toBe(
      "/app/notificacoes",
    );
    expect(sanitizeNotificationHref("/app/../login")).toBe("/app/notificacoes");
    expect(sanitizeNotificationHref("/app\\evil")).toBe("/app/notificacoes");
    expect(sanitizeNotificationHref("/app/assinaturas?tab=ativas")).toBe(
      "/app/assinaturas?tab=ativas",
    );

    // Proteção contra SSRF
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
    expect(validatePushEndpoint("https://attacker.example/hook").ok).toBe(
      false,
    );
  });

  it("evita falso alerta de fatura paga, evita repetição diária de erro persistente, evita flood inicial e mantém SW seguro", () => {
    const now = new Date("2026-12-13T12:00:00Z");

    // Fatura paga integralmente NÃO gera aviso; conexão já alertada ontem no mesmo estado NÃO repete hoje!
    const suppressed = evaluateFinancialEvents({
      referenceDate: "2026-12-13",
      upcomingBills: [
        {
          id: "bill-paid",
          cardName: "Cartão Pago",
          dueDateIso: "2026-12-15",
          daysUntilDue: 2,
          isPaidInFull: true,
        },
      ],
      sync: {
        expiredConnections: 1,
        failedConnections: 0,
        staleConnections: 0,
        succeededConnections: 0,
        dateKey: "2026-12-13",
        previousAlertState: "expired:1",
        previousAlertAt: new Date("2026-12-12T12:00:00Z"),
        now,
      },
      monthlyExpenseChangePercent: 28,
      cardCoverageGapDetected: true,
    });
    expect(suppressed.some((e) => e.category === "bills")).toBe(false);
    expect(suppressed.some((e) => e.category === "sync")).toBe(false);
    // Inteligência financeira integrada de ponta a ponta!
    expect(
      suppressed.filter((e) => e.category === "intelligence"),
    ).toHaveLength(2);

    // Após 7 dias no estado expirado OU transição de estado -> reavisa!
    const reAlert = evaluateFinancialEvents({
      referenceDate: "2026-12-20",
      sync: {
        expiredConnections: 1,
        failedConnections: 0,
        staleConnections: 0,
        succeededConnections: 0,
        dateKey: "2026-12-20",
        previousAlertState: "expired:1",
        previousAlertAt: new Date("2026-12-12T12:00:00Z"),
        now: new Date("2026-12-20T12:00:00Z"),
      },
    });
    expect(
      reAlert.some((e) => e.dedupeKey.startsWith("evt:sync:expired:")),
    ).toBe(true);

    // Primeira execução baseline NÃO inunda o usuário com variações históricas antigas
    const initialRun = evaluateFinancialEvents({
      referenceDate: "2026-12-13",
      monthlyExpenseChangePercent: 35,
      cardCoverageGapDetected: true,
      isInitialBaselineRun: true,
    });
    expect(initialRun).toHaveLength(0);

    // Audita política estrita do Service Worker (cache prefix, URL origin/pathname, logout cleanup)
    const sw = fs.readFileSync(
      path.join(process.cwd(), "public", "sw.js"),
      "utf8",
    );
    expect(sw).toContain('const CACHE_PREFIX = "codefinance-"');
    expect(sw).toContain("key.startsWith(CACHE_PREFIX)");
    expect(sw).toContain("new URL(trimmed, self.location.origin)");
    expect(sw).toContain("CODEFINANCE_CLEAR_PRIVATE");
    expect(sw).toContain("getNotifications");
    expect(sw).toContain("isResponseCacheable");
    expect(sw).toContain('caches.match("/offline")');
  });
});
