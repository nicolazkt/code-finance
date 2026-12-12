import { Decimal } from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  findAutomaticRefundMatch,
  summarizeRefundBreakdown,
  type FinancialRecordWithOriginal,
} from "@/domain/finance/cash-flow.mts";
import {
  automaticCategorySuggestion,
  categoryCatalog,
  merchantEvidence,
} from "@/domain/finance/category-catalog.mts";
import { classifyTransaction } from "@/domain/finance/classification.mts";
import {
  categoryKindFor,
  classificationToNatural,
  movementConfidence,
  movementPriorityScore,
  naturalToClassification,
  safeSimilarRuleSeed,
} from "@/domain/finance/classification-confidence.mts";
import {
  experienceRange,
  observedMovements,
  recurringMovements,
  type ExperienceMovement,
  type MovementMetadata,
} from "@/domain/finance/experience-analytics.mts";
import { financialHealth } from "@/domain/finance/experience-health.mts";
import { summarizeIntelligence } from "@/domain/finance/experience-intelligence-summary.mts";
import { movementDate } from "@/domain/finance/values.mts";

const catalog = new Map(categoryCatalog.map(({ key }) => [key, key]));
const emptyHistory = new Map<string, string>();

describe("Financial Intelligence 2.0 — Categorização, reembolsos e PIX pragmático", () => {
  it("reconhece reembolsos explícitos de estabelecimentos (99, Uber, iFood, compra, pagamento, PIX) e sugere categoria correspondente", () => {
    const cases = [
      {
        description: "REEMBOLSO 99",
        category: "Taxi and ride-hailing",
        expectedCategory: "ride",
      },
      {
        description: "ESTORNO UBER TRIP",
        category: "Transportation",
        expectedCategory: "ride",
      },
      {
        description: "DEVOLUÇÃO IFOOD",
        category: "Food delivery",
        expectedCategory: "delivery",
      },
      {
        description: "REEMBOLSO DE COMPRA MERCADO LIVRE",
        category: "Online shopping",
        expectedCategory: "shopping",
      },
      {
        description: "ESTORNO DE PAGAMENTO DROGASIL",
        category: "Pharmacy",
        expectedCategory: "pharmacy",
      },
      {
        description: "DEVOLUÇÃO PIX 99APP",
        category: "Cashback",
        expectedCategory: "ride",
      },
    ];

    for (const item of cases) {
      const cls = classifyTransaction(
        {
          amount: "24.50",
          type: "CREDIT",
          category: item.category,
          description: item.description,
          operationType: "PIX",
        },
        "BANK",
      );
      expect(cls, item.description).toBe("REVERSAL");

      const suggestion = automaticCategorySuggestion(
        {
          classification: cls,
          category: item.category,
          merchantName: null,
          description: item.description,
          operationType: "PIX",
        },
        catalog,
        emptyHistory,
      );
      expect(suggestion.id, item.description).toBe(item.expectedCategory);
    }

    // Estorno no cartão de crédito (desconto/anuidade/estorno)
    expect(
      classifyTransaction(
        {
          amount: "-19.90",
          type: "CREDIT",
          category: "Bank fees",
          description: "Desconto anuidade cartão",
          operationType: "OPERACOES_CREDITO_CONTRATADAS_CARTAO",
        },
        "CREDIT",
      ),
    ).toBe("REVERSAL");

    // Normalização de prefixos brasileiros preservando marcas curtas como 99
    expect(merchantEvidence("REEMBOLSO 99")?.category).toBe("ride");
    expect(merchantEvidence("IFD*RESTAURANTE EXEMPLO")?.category).toBe(
      "delivery",
    );
  });

  it("vincula estorno parcial apenas com evidência inequívoca e nunca desconta duas vezes", () => {
    const original = {
      id: "orig-1",
      accountId: "acc-1",
      accountType: "BANK" as const,
      amount: "-100.00",
      currency: "BRL",
      status: "POSTED",
      classification: "EXPENSE",
      category: "Transporte por app",
      categoryId: "ride",
      merchantName: "99",
      description: "Compra 99APP",
      movementDate: new Date("2026-10-10"),
      transfer: false,
      operationType: "PIX",
      original: null,
    };

    const partialRefund1 = {
      id: "ref-1",
      accountId: "acc-1",
      accountType: "BANK" as const,
      amount: "40.00",
      currency: "BRL",
      status: "POSTED",
      classification: "REVERSAL",
      category: "Transporte por app",
      categoryId: "ride",
      merchantName: "99",
      description: "REEMBOLSO 99",
      movementDate: new Date("2026-10-12"),
      transfer: false,
      operationType: "PIX",
      original,
    };

    const match1 = findAutomaticRefundMatch(partialRefund1, [original]);
    expect(match1?.id).toBe("orig-1");

    // Excede o saldo restante do lançamento original -> não vincula automaticamente
    const exceeds = findAutomaticRefundMatch(
      {
        ...partialRefund1,
        id: "ref-2",
        amount: "70.00",
        movementDate: new Date("2026-10-13"),
      },
      [original],
      new Map([["orig-1", new Decimal("40.00")]]),
    );
    expect(exceeds).toBeNull();

    // Reembolso sem lançamento original permanece separado em unlinkedRefunds
    const unlinkedRefund: FinancialRecordWithOriginal = {
      ...partialRefund1,
      id: "ref-unlinked",
      amount: "15.00",
      original: null,
    };

    const breakdown = summarizeRefundBreakdown(
      [original, partialRefund1, unlinkedRefund],
      "BRL",
    );
    expect(breakdown).toEqual({
      grossExpense: "100",
      reconciledRefunds: "40",
      unlinkedRefunds: "15",
      unlinkedRefundCount: 1,
      netExpense: "60",
    });
  });

  it("classifica PIX avulso para terceiro de forma pragmática, mantém PIX ambíguo/recebido a esclarecer e preserva fluxos excluídos", () => {
    // PIX avulso com destinatário nomeado -> EXPENSE provisório em Pagamentos a terceiros
    const pixThirdParty = {
      amount: "-35.00",
      type: "DEBIT",
      category: "Transfer - PIX",
      operationType: "PIX",
      description: "Transferência enviada pelo Pix - João Silva",
    };
    expect(classifyTransaction(pixThirdParty, "BANK")).toBe("EXPENSE");
    const pixSuggestion = automaticCategorySuggestion(
      { ...pixThirdParty, merchantName: null, classification: "EXPENSE" },
      catalog,
      emptyHistory,
    );
    expect(pixSuggestion).toEqual({
      id: "third-party-payments",
      reason: "PROVISIONAL_PIX",
    });
    expect(
      movementConfidence({
        classification: "EXPENSE",
        classificationOrigin: "AUTOMATIC",
        categoryOrigin: "AUTOMATIC",
        categoryReason: "PROVISIONAL_PIX",
        reviewState: "CLASSIFIED",
      }),
    ).toBe("provisional");

    // PIX enviado genérico sem contraparte -> permanece UNCLASSIFIED (Saída a esclarecer)
    expect(
      classifyTransaction(
        {
          amount: "-250.00",
          type: "DEBIT",
          category: "Transfer - PIX",
          operationType: "PIX",
          description: "PIX enviado",
        },
        "BANK",
      ),
    ).toBe("UNCLASSIFIED");

    // PIX recebido desconhecido -> NUNCA classificado automaticamente como renda
    expect(
      classifyTransaction(
        {
          amount: "420.00",
          type: "CREDIT",
          category: "Transfer - PIX",
          operationType: "PIX",
          description: "Transferência recebida pelo Pix - Maria Souza",
        },
        "BANK",
      ),
    ).toBe("UNCLASSIFIED");

    // Transferência entre contas próprias -> INTERNAL_TRANSFER
    expect(
      classifyTransaction(
        {
          amount: "-800.00",
          type: "DEBIT",
          category: "Same person transfer - PIX",
          operationType: "PIX",
          description: "PIX mesma titularidade",
        },
        "BANK",
      ),
    ).toBe("INTERNAL_TRANSFER");

    // Pagamento de fatura -> BILL_PAYMENT
    expect(
      classifyTransaction(
        {
          amount: "-1450.00",
          type: "DEBIT",
          category: "Credit card payment",
          operationType: "PAGAMENTO_FATURA",
          description: "Pagamento de fatura cartão",
        },
        "BANK",
      ),
    ).toBe("BILL_PAYMENT");

    // Aplicação financeira mesmo quando operação vem invertida em débito de Investments
    expect(
      classifyTransaction(
        {
          amount: "-500.00",
          type: "DEBIT",
          category: "Investments",
          operationType: "RESGATE_APLIC_FINANCEIRA",
          description: "Aplicação CDB resgate diário",
        },
        "BANK",
      ),
    ).toBe("INVESTMENT_APPLICATION");
  });

  it("diferencia assinatura recorrente com pequena variação de compra parcelada temporária", () => {
    const baseRow = (
      id: string,
      day: string,
      amount: string,
      category: string,
    ): ExperienceMovement => ({
      id,
      accountId: "acc-1",
      accountType: "CREDIT",
      amount,
      currency: "BRL",
      status: "POSTED",
      classification: "EXPENSE",
      category,
      movementDate: movementDate(day),
      transfer: false,
      operationType: null,
      original: null,
    });

    const rows: ExperienceMovement[] = [
      baseRow("sub-1", "2026-08-05", "55.90", "Streaming"),
      baseRow("sub-2", "2026-09-07", "59.90", "Streaming"),
      baseRow("sub-3", "2026-10-05", "59.90", "Streaming"),
      baseRow("inst-1", "2026-08-10", "200.00", "Compras"),
      baseRow("inst-2", "2026-09-10", "200.00", "Compras"),
      baseRow("inst-3", "2026-10-10", "200.00", "Compras"),
    ];

    const metadata = new Map<string, MovementMetadata>([
      [
        "sub-1",
        {
          categoryId: "streaming",
          description: "NETFLIX.COM",
          merchantName: "Netflix",
          institutionKey: "conn-1",
          institution: "Banco",
          paymentMethod: "CREDIT",
          totalInstallments: null,
        },
      ],
      [
        "sub-2",
        {
          categoryId: "streaming",
          description: "NETFLIX.COM",
          merchantName: "Netflix",
          institutionKey: "conn-1",
          institution: "Banco",
          paymentMethod: "CREDIT",
          totalInstallments: null,
        },
      ],
      [
        "sub-3",
        {
          categoryId: "streaming",
          description: "NETFLIX.COM",
          merchantName: "Netflix",
          institutionKey: "conn-1",
          institution: "Banco",
          paymentMethod: "CREDIT",
          totalInstallments: null,
        },
      ],
      [
        "inst-1",
        {
          categoryId: "shopping",
          description: "LOJA ELETRO 1/6",
          merchantName: "Loja Eletro",
          institutionKey: "conn-1",
          institution: "Banco",
          paymentMethod: "CREDIT",
          totalInstallments: 6,
        },
      ],
      [
        "inst-2",
        {
          categoryId: "shopping",
          description: "LOJA ELETRO 2/6",
          merchantName: "Loja Eletro",
          institutionKey: "conn-1",
          institution: "Banco",
          paymentMethod: "CREDIT",
          totalInstallments: 6,
        },
      ],
      [
        "inst-3",
        {
          categoryId: "shopping",
          description: "LOJA ELETRO 3/6",
          merchantName: "Loja Eletro",
          institutionKey: "conn-1",
          institution: "Banco",
          paymentMethod: "CREDIT",
          totalInstallments: 6,
        },
      ],
    ]);

    const observed = observedMovements(rows, metadata);
    const recurring = recurringMovements(observed, "2026-10-15");

    expect(recurring).toHaveLength(1);
    expect(recurring[0].label).toBe("Netflix");
  });

  it("rejeita regras excessivamente amplas e filtra categorias compatíveis no fluxo natural", () => {
    // Rejeita descrições genéricas como PIX enviado
    expect(
      safeSimilarRuleSeed({
        description: "PIX enviado",
        merchantName: null,
        amount: "-40.00",
      }),
    ).toBeNull();

    // Aceita estabelecimento ou descrição específica
    expect(
      safeSimilarRuleSeed({
        description: "PIX ENVIADO - PADARIA CENTRAL",
        merchantName: null,
        amount: "-25.00",
      }),
    ).toMatchObject({
      criterion: "description",
      amountSign: "NEGATIVE",
    });

    const cats = [
      { id: "1", starterKey: "groceries", parentId: null },
      { id: "2", starterKey: "salary", parentId: null },
      { id: "3", starterKey: null, parentId: null },
    ];
    expect(categoryKindFor(cats[0], cats)).toBe("EXPENSE");
    expect(categoryKindFor(cats[1], cats)).toBe("INCOME");
    expect(categoryKindFor(cats[2], cats)).toBe("BOTH");

    expect(classificationToNatural("INVESTMENT_APPLICATION")).toBe(
      "INVESTMENT",
    );
    expect(naturalToClassification("INVESTMENT", true)).toBe(
      "INVESTMENT_REDEMPTION",
    );
    expect(naturalToClassification("INVESTMENT", false)).toBe(
      "INVESTMENT_APPLICATION",
    );

    // Prioridade maior para movimentação desconhecida de alto valor
    const lowPriority = movementPriorityScore({
      amountAbs: 18,
      classification: "UNCLASSIFIED",
      monthlyExpenseBaseline: 4000,
    });
    const highPriority = movementPriorityScore({
      amountAbs: 1200,
      classification: "UNCLASSIFIED",
      hasTransferCandidate: true,
      monthlyExpenseBaseline: 4000,
    });
    expect(highPriority).toBeGreaterThan(lowPriority);
  });
});

describe("Financial Intelligence 2.0 — Saúde financeira, despesas e obrigações automáticas", () => {
  it("separa Dados insuficientes, Avaliação estimada (com faixa) e Avaliação consolidada sem zerar indisponíveis", () => {
    // 1. Dados insuficientes (<2 meses ou <70% cobertura monetária)
    const insufficient = financialHealth({
      income: "5000",
      expense: "3200",
      essential: "1800",
      liquidity: null,
      recurring: null,
      obligations: null,
      comparableMonths: 1,
      coverageSufficient: false,
      monetaryCoveragePercent: 60,
      healthTarget: 6,
    });
    expect(insufficient.assessmentState).toBe("insufficient");
    expect(insufficient.score).toBeNull();
    expect(insufficient.scoreRange).toBeNull();

    // 2. Avaliação estimada: nota transparente apenas sobre componentes conhecidos + faixa algébrica
    const estimated = financialHealth({
      income: "6000",
      expense: "3600",
      essential: "2000",
      liquidity: "10000",
      recurring: "1200",
      obligations: null, // 15% de peso indisponível
      comparableMonths: 2,
      coverageSufficient: false,
      liquiditySufficient: true,
      obligationsConfirmed: false,
      obligationsAutomatic: false,
      monetaryCoveragePercent: 94,
      classifiedCountPercent: 92,
      unresolvedOutflowsMonthly: "120",
      provisionalExpenseMonthly: "400",
      healthTarget: 6,
    });
    expect(estimated.assessmentState).toBe("estimated");
    expect(estimated.score).not.toBeNull();
    expect(estimated.scoreRange).not.toBeNull();
    expect(estimated.scoreRange!.min).toBeLessThanOrEqual(estimated.score!);
    expect(estimated.scoreRange!.max).toBeGreaterThanOrEqual(estimated.score!);
    expect(estimated.coverage.monetaryPercent).toBe(94);
    expect(estimated.coverage.weightPercent).toBe(85);

    // PIX provisório amplia o teto de incerteza (max sobe quando há gasto provisório)
    const withoutProvisional = financialHealth({
      income: "6000",
      expense: "5400",
      essential: "2000",
      liquidity: "6000",
      recurring: "1200",
      obligations: "1200",
      comparableMonths: 2,
      coverageSufficient: false,
      liquiditySufficient: true,
      obligationsConfirmed: false,
      obligationsAutomatic: true,
      monetaryCoveragePercent: 95,
      provisionalExpenseMonthly: "0",
      healthTarget: 6,
    });
    const withProvisional = financialHealth({
      income: "6000",
      expense: "5400",
      essential: "2000",
      liquidity: "6000",
      recurring: "1200",
      obligations: "1200",
      comparableMonths: 2,
      coverageSufficient: false,
      liquiditySufficient: true,
      obligationsConfirmed: false,
      obligationsAutomatic: true,
      monetaryCoveragePercent: 95,
      provisionalExpenseMonthly: "1200",
      healthTarget: 6,
    });
    expect(withProvisional.scoreRange!.max).toBeGreaterThan(
      withoutProvisional.scoreRange!.max,
    );

    // 3. Movimentação desconhecida de alto valor amplia a incerteza para baixo (min cai)
    const highUnresolved = financialHealth({
      income: "6000",
      expense: "3600",
      essential: "2000",
      liquidity: "10000",
      recurring: "1200",
      obligations: null,
      comparableMonths: 2,
      coverageSufficient: false,
      liquiditySufficient: true,
      obligationsConfirmed: false,
      obligationsAutomatic: false,
      monetaryCoveragePercent: 72,
      unresolvedOutflowsMonthly: "2000",
      healthTarget: 6,
    });
    expect(highUnresolved.assessmentState).toBe("estimated");
    expect(highUnresolved.scoreRange!.min).toBeLessThan(
      estimated.scoreRange!.min,
    );

    // 4. Avaliação consolidada (3 meses, cobertura completa, todos os 6 indicadores)
    const consolidated = financialHealth({
      income: "6000",
      expense: "3600",
      essential: "2000",
      liquidity: "15000",
      recurring: "1200",
      obligations: "1200",
      comparableMonths: 3,
      coverageSufficient: true,
      liquiditySufficient: true,
      obligationsConfirmed: true,
      monetaryCoveragePercent: 100,
      classifiedCountPercent: 100,
      healthTarget: 6,
    });
    expect(consolidated.assessmentState).toBe("consolidated");
    expect(consolidated.score).not.toBeNull();
    expect(consolidated.scoreRange).toBeNull();
  });

  it("calcula estimativa automática de despesas (mediana em outlier + liquidez de investimentos) e previsão de obrigações sem dupla contagem", () => {
    const now = new Date("2026-10-15T12:00:00Z");
    const range = experienceRange({}, now);

    const rows: ExperienceMovement[] = [];
    const metadata = new Map<string, MovementMetadata>();

    const addTx = (
      id: string,
      date: string,
      amount: string,
      classification: "INCOME" | "EXPENSE" | "UNCLASSIFIED" | "REVERSAL",
      opts?: {
        accountId?: string;
        accountType?: "BANK" | "CREDIT";
        category?: string | null;
        categoryId?: string | null;
        categoryKey?: string | null;
        merchantName?: string | null;
        reviewState?: string;
      },
    ) => {
      rows.push({
        id,
        accountId: opts?.accountId ?? "bank-1",
        accountType: opts?.accountType ?? "BANK",
        amount,
        currency: "BRL",
        status: "POSTED",
        classification,
        category: opts?.category ?? "Sem categoria",
        movementDate: movementDate(date),
        transfer: false,
        operationType: null,
        original: null,
      });
      metadata.set(id, {
        categoryId: opts?.categoryId ?? null,
        description: opts?.merchantName ?? id,
        merchantName: opts?.merchantName ?? null,
        institutionKey: "conn-1",
        institution: "Banco Exemplo",
        paymentMethod: "PIX",
        totalInstallments: null,
      });
    };

    // Julho: renda 8000, despesa normal 3000 (2000 essencial + 1000 lazer)
    addTx("inc-7", "2026-07-05", "8000", "INCOME", {
      category: "Salário",
      categoryKey: "salary",
      merchantName: "Empresa",
    });
    addTx("ess-7", "2026-07-10", "-2000", "EXPENSE", {
      category: "Moradia",
      categoryId: "housing",
      categoryKey: "housing",
      merchantName: "Aluguel Central",
    });
    addTx("var-7", "2026-07-15", "-1000", "EXPENSE", {
      category: "Lazer",
      categoryId: "leisure",
      categoryKey: "leisure",
      merchantName: "Restaurante A",
    });
    // Agosto: renda 8000, despesa normal 3000
    addTx("inc-8", "2026-08-05", "8000", "INCOME", {
      category: "Salário",
      categoryKey: "salary",
      merchantName: "Empresa",
    });
    addTx("ess-8", "2026-08-10", "-2000", "EXPENSE", {
      category: "Moradia",
      categoryId: "housing",
      categoryKey: "housing",
      merchantName: "Aluguel Central",
    });
    addTx("var-8", "2026-08-15", "-1000", "EXPENSE", {
      category: "Lazer",
      categoryId: "leisure",
      categoryKey: "leisure",
      merchantName: "Restaurante B",
    });
    // Setembro: renda 8000, despesa extraordinária (outlier 9000!) -> deve acionar mediana!
    addTx("inc-9", "2026-09-05", "8000", "INCOME", {
      category: "Salário",
      categoryKey: "salary",
      merchantName: "Empresa",
    });
    addTx("ess-9", "2026-09-10", "-2000", "EXPENSE", {
      category: "Moradia",
      categoryId: "housing",
      categoryKey: "housing",
      merchantName: "Aluguel Central",
    });
    addTx("out-9", "2026-09-20", "-7000", "EXPENSE", {
      category: "Viagens",
      categoryId: "travel",
      categoryKey: "travel",
      merchantName: "Passagem Extra",
    });
    // 1 PIX recebido desconhecido pequeno -> vai para Entradas a esclarecer
    addTx("unres-in", "2026-09-22", "150", "UNCLASSIFIED", {
      reviewState: "PENDING",
    });

    const summary = summarizeIntelligence({
      flow: { rows, metadata },
      range,
      now,
      healthTarget: 6,
      observations: [],
      preferences: {
        healthCommitment: "900",
        healthCommitmentDate: movementDate("2026-08-01"),
      },
      connections: [
        {
          id: "conn-1",
          name: "Banco Exemplo",
          source: "FIXTURE",
          availability: "AVAILABLE",
          lastSuccessfulSyncAt: now,
          institutionUpdatedAt: now,
          consentExpiresAt: null,
          checkpoints: [
            {
              step: "TRANSACTIONS",
              scope: "bank-1",
              availability: "AVAILABLE",
              catalogToken: "tok-1",
              throughDate: movementDate("2026-10-15"),
            },
          ],
          accounts: [
            {
              id: "bank-1",
              type: "BANK",
              currency: "BRL",
              availability: "AVAILABLE",
              balance: "5000.00",
              catalogToken: "tok-1",
              balanceInvestmentTreatment: "EXCLUDES",
              snapshots: [
                {
                  observedOn: movementDate("2026-10-15"),
                  catalogToken: "tok-1",
                },
              ],
            },
            {
              id: "card-1",
              type: "CREDIT",
              currency: "BRL",
              availability: "AVAILABLE",
              balance: "0",
              catalogToken: "tok-1",
              balanceInvestmentTreatment: null,
              snapshots: [],
            },
          ],
          investments: [
            {
              balance: "7000.00",
              amountWithdrawal: "7000.00",
              currency: "BRL",
              status: "ACTIVE",
              type: "FIXED_INCOME",
              availability: "AVAILABLE",
              positionDate: movementDate("2026-10-15"),
              catalogToken: "tok-1",
            },
          ],
        },
      ],
      obligations: [
        {
          id: "loan-1",
          title: "Parcela financiamento",
          dueDate: movementDate("2026-10-28"),
          currency: "BRL",
          availability: "AVAILABLE",
          balance: "450.00",
        },
      ],
      bills: [
        // Fatura SEM pagamentos registrados -> NÃO pode ser contada como dívida confirmada!
        {
          id: "bill-unconfirmed",
          accountId: "card-1",
          dueDate: movementDate("2026-10-25"),
          currency: "BRL",
          totalAmount: "1800.00",
          account: { name: "Cartão Exemplo" },
          payments: [],
        },
      ],
    });

    // Mediana selecionada automaticamente por causa do mês extraordinário (média 5000 vs mediana 3000)
    expect(summary.expenseEstimate.method).toBe("median");
    expect(summary.expenseEstimate.netExpenseMedian).toBe("3000");
    expect(summary.expenseEstimate.netExpenseAverage).toBe("5000");
    expect(summary.expenseEstimate.netExpenseReference).toBe("3000");

    // Liquidez imediata usa SOMENTE saldos bancários (5000 -> 2.5 meses);
    // investimento resgatável (7000) fica separado e calcula reserva complementar (6 meses)
    expect(summary.expenseEstimate.immediateLiquidity).toBe("5000");
    expect(summary.expenseEstimate.potentiallyRedeemableLiquidity).toBe("7000");
    expect(summary.expenseEstimate.reserveLiquidityTotal).toBe("5000");
    expect(summary.expenseEstimate.reserveMonths).toBe("2.5");
    expect(summary.expenseEstimate.reserveMonthsWithRedeemable).toBe("6");

    // Obrigações 30 dias: parcela confirmada (450) + aluguel recorrente bancário projetado (2000) = 2450
    // Fatura de 1800 sem confirmação de pagamento NÃO entra como dívida confirmada!
    expect(summary.obligationsForecast.confirmedTotal).toBe("450");
    expect(summary.obligationsForecast.projectedTotal).toBe("2000");
    expect(summary.obligationsForecast.total).toBe("2450");
    expect(summary.obligationsForecast.unconfirmedBillsCount).toBe(1);
    expect(summary.obligationsForecast.unconfirmedBillsTotal).toBe("1800");
    expect(summary.obligationsForecast.manualOverride?.outdated).toBe(true);

    // Entradas a esclarecer separadas
    expect(summary.clarification.unresolvedInflowsCount).toBe(1);
    expect(summary.clarification.unresolvedInflowsTotal).toBe("150");

    // Saúde financeira funciona automaticamente sem depender de confirmação semanal!
    expect(summary.health.assessmentState).toBe("estimated");
    expect(summary.health.score).not.toBeNull();
  });

  it("não infla cobertura monetária com transferências/aplicações, não presume zero em obrigações ausentes e separa saldo total de empréstimos e carência de investimentos", () => {
    const now = new Date("2026-10-15T12:00:00Z");
    const range = experienceRange({}, now);
    const rows: ExperienceMovement[] = [
      // Fluxo econômico pequeno (1000 classificado, 1000 sem classificação -> 50% cobertura real!)
      {
        id: "inc-8",
        accountId: "bank-1",
        accountType: "BANK",
        amount: "500",
        currency: "BRL",
        status: "POSTED",
        classification: "INCOME",
        category: "Salário",
        movementDate: movementDate("2026-08-05"),
        transfer: false,
        operationType: null,
        original: null,
      },
      {
        id: "exp-8",
        accountId: "bank-1",
        accountType: "BANK",
        amount: "-500",
        currency: "BRL",
        status: "POSTED",
        classification: "EXPENSE",
        category: "Pagamentos a terceiros",
        categoryReason: "PROVISIONAL_PIX",
        movementDate: movementDate("2026-08-10"),
        transfer: false,
        operationType: "PIX",
        original: null,
      },
      {
        id: "uncl-8",
        accountId: "bank-1",
        accountType: "BANK",
        amount: "-1000",
        currency: "BRL",
        status: "POSTED",
        classification: "UNCLASSIFIED",
        category: "Sem categoria",
        movementDate: movementDate("2026-08-15"),
        transfer: false,
        operationType: "PIX",
        original: null,
      },
      // Transferência interna GIGANTE de R$ 50.000 -> NÃO pode inflar cobertura monetária!
      {
        id: "huge-transfer",
        accountId: "bank-1",
        accountType: "BANK",
        amount: "-50000",
        currency: "BRL",
        status: "POSTED",
        classification: "INTERNAL_TRANSFER",
        category: "Sem categoria",
        movementDate: movementDate("2026-08-20"),
        transfer: false,
        operationType: "PIX",
        original: null,
      },
      // Aplicação GIGANTE de R$ 30.000 -> NÃO pode inflar cobertura monetária!
      {
        id: "huge-app",
        accountId: "bank-1",
        accountType: "BANK",
        amount: "-30000",
        currency: "BRL",
        status: "POSTED",
        classification: "INVESTMENT_APPLICATION",
        category: "Sem categoria",
        movementDate: movementDate("2026-08-21"),
        transfer: false,
        operationType: "APLIC_FINANCEIRA",
        original: null,
      },
    ];

    const summary = summarizeIntelligence({
      flow: { rows, metadata: new Map() },
      range,
      now,
      healthTarget: 6,
      observations: [],
      preferences: null,
      connections: [
        {
          id: "conn-1",
          name: "Banco Exemplo",
          source: "FIXTURE",
          availability: "AVAILABLE",
          lastSuccessfulSyncAt: now,
          institutionUpdatedAt: now,
          consentExpiresAt: null,
          checkpoints: [
            {
              step: "ACCOUNTS",
              scope: "",
              availability: "AVAILABLE",
              catalogToken: "tok-1",
              throughDate: movementDate("2026-10-15"),
            },
            {
              step: "INVESTMENTS",
              scope: "",
              availability: "AVAILABLE",
              catalogToken: "tok-1",
              throughDate: movementDate("2026-10-15"),
            },
          ],
          accounts: [
            {
              id: "bank-1",
              type: "BANK",
              currency: "BRL",
              availability: "AVAILABLE",
              balance: "1000.00",
              catalogToken: "tok-1",
              balanceInvestmentTreatment: "EXCLUDES",
              snapshots: [
                {
                  observedOn: movementDate("2026-10-15"),
                  catalogToken: "tok-1",
                },
              ],
            },
          ],
          investments: [
            // Investimento com vencimento futuro (carência) -> vai para lockedInvestmentsTotal!
            // Investimento com vencimento futuro e amountWithdrawal recente -> potencialmente resgatável (CDB com liquidez diária não é bloqueado só pela dueDate)
            {
              balance: "10000.00",
              amountWithdrawal: "10000.00",
              currency: "BRL",
              status: "ACTIVE",
              type: "FIXED_INCOME",
              availability: "AVAILABLE",
              positionDate: movementDate("2026-10-15"),
              dueDate: movementDate("2028-01-01"),
              catalogToken: "tok-1",
            },
            // Investimento explicitamente bloqueado / sem liquidez antes do vencimento -> locked
            {
              balance: "4000.00",
              amountWithdrawal: null,
              currency: "BRL",
              status: "ACTIVE",
              type: "FIXED_INCOME",
              availability: "AVAILABLE",
              positionDate: movementDate("2026-10-15"),
              dueDate: movementDate("2028-01-01"),
              liquidityCondition: "LOCKED",
              catalogToken: "tok-1",
            },
            // Investimento desatualizado (>7 dias) -> excluído de liquidez imediata/resgatável!
            {
              balance: "5000.00",
              amountWithdrawal: "5000.00",
              currency: "BRL",
              status: "ACTIVE",
              type: "FIXED_INCOME",
              availability: "AVAILABLE",
              positionDate: movementDate("2026-09-01"),
              dueDate: null,
              catalogToken: "tok-1",
            },
          ],
        },
      ],
      obligations: [
        // Saldo total de empréstimo (NÃO parcela 30 dias!) -> vai para unconfirmedLiabilities!
        {
          id: "loan-total",
          title: "Empréstimo pessoal",
          dueDate: movementDate("2026-10-25"),
          currency: "BRL",
          availability: "AVAILABLE",
          balance: "15000.00",
          principal: "20000.00",
        },
      ],
      bills: [],
    });

    // Cobertura monetária real é exatamente 50% (1000 / 2000), imune aos R$ 80.000 de transferência/aplicação!
    expect(summary.health.coverage.monetaryPercent).toBe(50);
    // PIX provisório contabilizado em clarification
    expect(summary.clarification.provisionalExpenseCount).toBe(1);
    expect(summary.clarification.provisionalExpenseTotal).toBe("500");
    // Sem obrigações confirmadas nem recorrentes -> total permanece null (NUNCA "0"!)
    expect(summary.obligationsForecast.total).toBeNull();
    expect(summary.obligationsForecast.unconfirmedLiabilitiesCount).toBe(1);
    expect(summary.obligationsForecast.unconfirmedLiabilitiesTotal).toBe(
      "15000",
    );
    // CDB com vencimento futuro e resgate recente -> potencialmente resgatável (nunca liquidez imediata),
    // investimento marcado como LOCKED -> bloqueado, e posição antiga -> liquidez desconhecida!
    expect(summary.expenseEstimate.potentiallyRedeemableLiquidity).toBe(
      "10000",
    );
    expect(summary.expenseEstimate.lockedInvestmentsTotal).toBe("4000");
    expect(summary.expenseEstimate.unknownLiquidityTotal).toBe("5000");
  });
});
