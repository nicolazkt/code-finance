import { describe, expect, it } from "vitest";
import { classifyTransaction } from "@/domain/finance/classification.mts";
import {
  buildHealthAttentionUrl,
  isHealthProvisionalRow,
  isHealthUnlinkedRefundRow,
  isHealthUnresolvedRow,
} from "@/domain/finance/classification-confidence.mts";
import { summarizeIntelligence } from "@/domain/finance/experience-intelligence-summary.mts";
import { financialHealth } from "@/domain/finance/experience-health.mts";
import { resolveInstitutionBrand } from "@/components/workspace/institution-badge";
import { accountDisplayName } from "@/server/data/financial-workspace.mts";
import {
  experienceRange,
  type MovementMetadata,
} from "@/domain/finance/experience-analytics.mts";
import type { FinancialClass } from "@/generated/prisma/enums.mts";

type FlowRow = Parameters<
  typeof summarizeIntelligence
>[0]["flow"]["rows"][number];

function movementDate(iso: string) {
  return new Date(`${iso}T00:00:00Z`);
}

function makeTxBuilder() {
  const rows: FlowRow[] = [];
  const metadata = new Map<string, MovementMetadata>();

  function addTx(
    id: string,
    date: string,
    amount: string,
    classification: FinancialClass,
    opts?: {
      accountId?: string;
      accountType?: "BANK" | "CREDIT";
      category?: string | null;
      description?: string;
      billId?: string | null;
      categoryReason?: string | null;
    },
  ) {
    const accountId = opts?.accountId ?? "bank-1";
    const accountType = opts?.accountType ?? "BANK";
    rows.push({
      id,
      accountId,
      accountType,
      movementDate: movementDate(date),
      amount,
      currency: "BRL",
      status: "POSTED",
      classification,
      category: opts?.category ?? "Sem categoria",
      categoryReason: opts?.categoryReason ?? null,
      operationType: null,
      transfer: false,
      original: null,
    });
    metadata.set(id, {
      categoryId: opts?.category ?? null,
      description: opts?.description ?? "Movimentação teste",
      merchantName: null,
      paymentMethod: accountType === "CREDIT" ? "CREDIT" : "PIX",
      totalInstallments: null,
      institution: "Nubank",
      institutionKey: "nubank",
    });
  }

  return { rows, metadata, addTx };
}

describe("Smart Experience 3.0 — Classificação de faturas e precisão estrutural", () => {
  it("reconhece variações reais de pagamento de fatura (inclusive literal 'Pagamento de fatura') sem gerar falso positivo em gastos ou recebimentos genéricos", () => {
    const bankBillDescriptions = [
      "Pagamento de fatura",
      "Pagamento fatura",
      "Pagto fatura Nubank",
      "Pgto cartão Itaú",
      "Liquidação de fatura",
      "Pagamento antecipado de fatura",
      "Débito automático de fatura",
    ];

    for (const description of bankBillDescriptions) {
      const result = classifyTransaction(
        {
          amount: "-1450.00",
          type: "DEBIT",
          description,
          category: "Transfers",
          operationType: "OUTROS",
        },
        "BANK",
      );
      expect(result, description).toBe("BILL_PAYMENT");
    }

    // No cartão de crédito (crédito negativo no padrão Pluggy), "Pagamento recebido" e "Pagamento efetuado" são BILL_PAYMENT
    for (const cardCreditDesc of [
      "Pagamento recebido",
      "Pagamento efetuado",
      "Crédito de pagamento",
    ]) {
      const cardResult = classifyTransaction(
        {
          amount: "-1450.00",
          type: "CREDIT",
          description: cardCreditDesc,
          category: "Transfers",
        },
        "CREDIT",
      );
      expect(cardResult, cardCreditDesc).toBe("BILL_PAYMENT");
    }

    // Teste NEGATIVO crítico: "Pagamento recebido" em CONTA BANCÁRIA (não cartão) NÃO pode virar BILL_PAYMENT!
    const bankGenericReceipt = classifyTransaction(
      {
        amount: "850.00",
        type: "CREDIT",
        description: "Pagamento recebido",
        category: "Transfers",
        operationType: "PIX",
      },
      "BANK",
    );
    expect(bankGenericReceipt).not.toBe("BILL_PAYMENT");
    expect(bankGenericReceipt).toBe("UNCLASSIFIED");

    // Teste NEGATIVO: gasto comum em cartão contendo "pagamento" não pode ser excluído como BILL_PAYMENT
    const ordinaryExpense = classifyTransaction(
      {
        amount: "89.90",
        type: "DEBIT",
        description: "PAGAMENTO ASSINATURA STREAMING",
        category: "Digital services",
      },
      "CREDIT",
    );
    expect(ordinaryExpense).toBe("EXPENSE");
  });

  it("preserva a precedência entre operações financeiras especiais, estornos, transferências e gastos comuns", () => {
    const refund = classifyTransaction(
      {
        amount: "24.50",
        type: "CREDIT",
        description: "REEMBOLSO 99 APP",
        category: "Transport",
      },
      "BANK",
    );
    expect(refund).toBe("REVERSAL");

    const investment = classifyTransaction(
      {
        amount: "-1000.00",
        type: "DEBIT",
        description: "APLICACAO CDB DI",
        category: "Investments",
      },
      "BANK",
    );
    expect(investment).toBe("INVESTMENT_APPLICATION");

    const internalTransfer = classifyTransaction(
      {
        amount: "-500.00",
        type: "DEBIT",
        description: "Transferência mesma titularidade",
        category: "Same person transfer - PIX",
      },
      "BANK",
    );
    expect(internalTransfer).toBe("INTERNAL_TRANSFER");
  });
});

describe("Smart Experience 3.0 — Janela consistente, cobertura de cartão, previsão 30 dias e reserva", () => {
  it("mantém janela coerente de 6 meses entre renda, despesas, economia e cobertura, detecta lacuna de cobertura de cartão sem dupla contagem e gera backtest da previsão de 30 dias", () => {
    const now = new Date("2026-10-15T12:00:00Z");
    const range = experienceRange({ periodo: "month" }, now);
    const { rows, metadata, addTx } = makeTxBuilder();
    const months = [
      "2026-04",
      "2026-05",
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
    ];

    for (const [idx, ym] of months.entries()) {
      addTx(`inc-${ym}`, `${ym}-05`, "6000.00", "INCOME", {
        category: "salary",
        description: "Salário Empresa",
      });
      addTx(`util-${ym}`, `${ym}-10`, "-200.00", "EXPENSE", {
        category: "utilities",
        description: "Conta de Internet Fibra",
      });
      // Gastos variáveis em supermercado (estabelecimentos e valores diferentes a cada mês, média 900/mês)
      addTx(
        `food-a-${ym}`,
        `${ym}-08`,
        `-${500 + (idx % 2) * 100}.00`,
        "EXPENSE",
        {
          category: "groceries",
          description: `Mercado Local ${idx + 1}`,
        },
      );
      addTx(
        `food-b-${ym}`,
        `${ym}-19`,
        `-${400 - (idx % 2) * 100}.00`,
        "EXPENSE",
        {
          category: "groceries",
          description: `Hortifruti Bairro ${idx + 1}`,
        },
      );
      // Gastos variáveis em transporte (média 600/mês)
      addTx(
        `ride-${ym}`,
        `${ym}-18`,
        `-${550 + (idx % 2) * 100}.00`,
        "EXPENSE",
        {
          category: "ride",
          description: `Corrida 99 ${idx + 1}`,
        },
      );
      // Apenas R$ 400 em compras de cartão importadas (CREDIT DEBIT positivo), mas pagamento de fatura de R$ 1.200 no banco -> lacuna de R$ 800/mês!
      addTx(`card-${ym}`, `${ym}-12`, "400.00", "EXPENSE", {
        accountId: "card-1",
        accountType: "CREDIT",
        category: "subscriptions",
        description: "Assinatura Streaming Plus",
        billId: `bill-${ym}`,
      });
      addTx(`billpay-${ym}`, `${ym}-22`, "-1200.00", "BILL_PAYMENT", {
        description: "Pagamento de fatura",
      });
    }

    const summary = summarizeIntelligence({
      flow: { rows, metadata },
      range,
      now,
      healthTarget: 6,
      observations: [],
      preferences: {
        healthCommitment: null,
        healthCommitmentDate: null,
      },
      connections: [
        {
          id: "conn-1",
          name: "Nubank",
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
              balance: "4200.00",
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
              id: "inv-daily",
              name: "CDB Diário Confirmado",
              balance: "3000.00",
              amountWithdrawal: "3000.00",
              currency: "BRL",
              status: "ACTIVE",
              type: "FIXED_INCOME",
              availability: "AVAILABLE",
              positionDate: movementDate("2026-10-15"),
              dueDate: movementDate("2028-01-01"),
              liquidityCondition: "IMMEDIATE",
              catalogToken: "tok-1",
            },
          ],
        },
      ],
      obligations: [],
      bills: [
        {
          id: "bill-next",
          accountId: "card-1",
          dueDate: movementDate("2026-10-25"),
          currency: "BRL",
          totalAmount: "950.00",
          account: {
            name: "Cartão Principal",
            displayName: "Cartão Dia a Dia",
          },
          payments: [],
        },
      ],
    });

    // Janela coerente de 6 meses (sem mistura silenciosa 3m/6m!)
    expect(summary.expenseEstimate.windowMonths).toBe(6);
    expect(summary.expenseEstimate.monthsUsed).toBe(6);
    expect(summary.history.from).toBe("2026-04-01");
    expect(summary.history.through).toBe("2026-09-30");
    expect(summary.monthlyHistory).toHaveLength(6);

    // Despesa observada líquida por mês = 200 + 900 + 600 + 400 = 2100 (NUNCA soma BILL_PAYMENT 1200!)
    expect(summary.expenseEstimate.netExpenseAverage).toBe("2100");
    // Lacuna de cobertura de cartão detectada separadamente: 1200 - 400 = 800/mês; complementar = 2900/mês
    expect(summary.expenseEstimate.cardCoverageGapMonthly).toBe("800");
    expect(summary.expenseEstimate.complementaryExpenseEstimate).toBe("2900");

    // Reserva: essenciais = 200 + 900 = 1100 (52% >= 30%), logo usa essenciais;
    // liquidez imediata = 4200 (banco) + 3000 (CDB confirmado DAILY) = 7200!
    expect(summary.expenseEstimate.confirmedInvestmentLiquidity).toBe("3000");
    expect(summary.expenseEstimate.immediateLiquidity).toBe("7200");
    expect(summary.expenseEstimate.reserveDenominatorKind).toBe("essential");

    // Previsão de gastos 30 dias separa compromissos + variáveis e inclui backtest retrospectivo
    expect(summary.spendingForecast.totalExpected).not.toBeNull();
    expect(summary.spendingForecast.variableBreakdown.length).toBeGreaterThan(
      0,
    );
    expect(summary.spendingForecast.backtest).not.toBeNull();
    expect(summary.spendingForecast.backtest?.month).toBe("2026-09");
  });

  it("evita subestimar reserva quando despesas essenciais representam menos de 30% do gasto total", () => {
    const now = new Date("2026-10-15T12:00:00Z");
    const range = experienceRange({ periodo: "month" }, now);
    const { rows, metadata, addTx } = makeTxBuilder();

    for (const ym of ["2026-07", "2026-08", "2026-09"]) {
      addTx(`inc-${ym}`, `${ym}-05`, "3000.00", "INCOME", {
        category: "salary",
        description: "Salário",
      });
      // Apenas R$ 81/mês de essenciais (~5,8% de R$ 1.400!)
      addTx(`ess-${ym}`, `${ym}-10`, "-81.00", "EXPENSE", {
        category: "utilities",
        description: "Conta de telefone",
      });
      addTx(`var-${ym}`, `${ym}-15`, "-1319.00", "EXPENSE", {
        category: "shopping",
        description: "Compras e transporte",
      });
    }

    const summary = summarizeIntelligence({
      flow: { rows, metadata },
      range,
      now,
      healthTarget: 6,
      observations: [],
      preferences: {
        healthCommitment: null,
        healthCommitmentDate: null,
      },
      connections: [
        {
          id: "conn-1",
          name: "Itaú",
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
              balance: "145.23",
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
          investments: [],
        },
      ],
      obligations: [],
      bills: [],
    });

    // Com R$ 145,23 de saldo e R$ 1.400 de gasto habitual, a reserva DEVE ser ~0,1 mês (NUNCA 1,8 meses!)
    expect(summary.expenseEstimate.reserveDenominatorKind).toBe("habitual");
    expect(summary.expenseEstimate.reserveDenominator).toBe("1400");
    expect(Number(summary.expenseEstimate.reserveMonths)).toBeCloseTo(0.1, 1);
    expect(summary.expenseEstimate.reserveDenominatorNote).toContain(
      "gasto mensal habitual",
    );
  });

  it("sinaliza incerteza de faixa quando o intervalo de pontuação atravessa classificações qualitativas diferentes", () => {
    const evaluation = financialHealth({
      income: "5000.00",
      expense: "3200.00",
      essential: "2000.00",
      reserveDenominator: "2000.00",
      liquidity: "10000.00",
      recurring: "1200.00",
      obligations: "1200.00",
      comparableMonths: 3,
      coverageSufficient: true,
      liquiditySufficient: true,
      obligationsConfirmed: true,
      obligationsAutomatic: true,
      monetaryCoveragePercent: 72,
      classifiedCountPercent: 80,
      unresolvedOutflowsMonthly: "1200.00",
      unresolvedInflowsMonthly: "600.00",
      provisionalExpenseMonthly: "500.00",
      healthTarget: 6,
    });

    expect(evaluation.assessmentState).toBe("estimated");
    expect(evaluation.scoreRange).not.toBeNull();
    expect(evaluation.scoreBandCrossesTier).toBe(true);
    expect(evaluation.rangeMinLabel).not.toBe(evaluation.rangeMaxLabel);
  });
});

describe("Smart Experience 3.0 — Paridade de links de pendências, identidade bancária e renomeação", () => {
  it("gera URLs de pendências da Saúde financeira com a mesma janela histórica e predica exatamente as mesmas movimentações", () => {
    const url = buildHealthAttentionUrl("2026-04-01", "2026-09-30", "health");
    expect(url).toBe(
      "/app/transacoes?from=2026-04-01&to=2026-09-30&attention=health",
    );

    const pendingOutflow = {
      status: "POSTED",
      currency: "BRL",
      classification: "UNCLASSIFIED",
      transfer: false,
    };
    const provisionalPix = {
      status: "POSTED",
      currency: "BRL",
      classification: "EXPENSE",
      categoryReason: "PROVISIONAL_PIX",
      transfer: false,
    };
    const normalExpense = {
      status: "POSTED",
      currency: "BRL",
      classification: "EXPENSE",
      categoryReason: "CATALOG",
      transfer: false,
    };

    expect(isHealthUnresolvedRow(pendingOutflow)).toBe(true);
    expect(isHealthUnresolvedRow(provisionalPix)).toBe(false);
    expect(isHealthProvisionalRow(provisionalPix)).toBe(true);
    expect(isHealthUnresolvedRow(normalExpense)).toBe(false);
    expect(isHealthProvisionalRow(normalExpense)).toBe(false);
  });

  it("resolve identidade visual local das instituições com fallback seguro e aplica nome amigável de cartões/contas preservando nome original", () => {
    expect(resolveInstitutionBrand("Nubank")?.monogram).toBe("Nu");
    expect(resolveInstitutionBrand("Itaú Unibanco")?.monogram).toBe("It");
    expect(resolveInstitutionBrand("Banco desconhecido XYZ")).toBeNull();
    expect(resolveInstitutionBrand(null)).toBeNull();

    expect(
      accountDisplayName({
        name: "Mastercard Platinum 9999",
        displayName: "Cartão principal do dia a dia",
      }),
    ).toBe("Cartão principal do dia a dia");
    expect(
      accountDisplayName({
        name: "Mastercard Platinum 9999",
        displayName: "   ",
      }),
    ).toBe("Mastercard Platinum 9999");
    expect(
      accountDisplayName({
        name: "Conta Corrente",
        displayName: null,
      }),
    ).toBe("Conta Corrente");
  });

  it("evita falsos positivos em pagamento antecipado genérico, faturas de concessionárias e estornos/reembolsos que mencionam fatura", () => {
    // Pagamento antecipado sem menção a fatura/cartão NÃO pode virar BILL_PAYMENT
    expect(
      classifyTransaction(
        {
          amount: "-1500.00",
          type: "DEBIT",
          description: "Pagamento antecipado aluguel",
          category: "Housing",
        },
        "BANK",
      ),
    ).toBe("EXPENSE");

    expect(
      classifyTransaction(
        {
          amount: "-280.00",
          type: "DEBIT",
          description: "Pagamento antecipado boleto fornecedor",
          category: "Services",
        },
        "BANK",
      ),
    ).toBe("EXPENSE");

    // Faturas de concessionárias (energia, água, internet, operadoras) NÃO podem virar pagamento de fatura de cartão
    for (const utilityDesc of [
      "Pagamento de fatura de energia",
      "Pagamento de fatura de água",
      "Pagamento de fatura VIVO",
      "Pagamento fatura ENEL",
      "Débito automático de fatura de internet",
    ]) {
      const res = classifyTransaction(
        {
          amount: "-185.00",
          type: "DEBIT",
          description: utilityDesc,
          category: "Utilities",
        },
        "BANK",
      );
      expect(res, utilityDesc).toBe("EXPENSE");
    }

    // Estornos / reembolsos que mencionam fatura DEVEM virar REVERSAL (crédito), nunca BILL_PAYMENT
    for (const refundDesc of [
      "Estorno pagamento de fatura",
      "Reembolso de fatura cartão",
      "Devolução pagamento de fatura",
    ]) {
      expect(
        classifyTransaction(
          {
            amount: "320.00",
            type: "CREDIT",
            description: refundDesc,
            category: "Credit card payment",
          },
          "BANK",
        ),
        refundDesc,
      ).toBe("REVERSAL");
    }
  });

  it("unifica substituição manual de obrigações, respeita ciclos de fatura, separa consumo de desembolso com parcelas, protege amountWithdrawal=0 e garante paridade de estornos", () => {
    const now = new Date("2026-10-15T12:00:00Z");
    const range = experienceRange({ periodo: "month" }, now);
    const { rows, metadata, addTx } = makeTxBuilder();

    // Compra no ciclo anterior (2026-03) compensando pagamento de fatura em 2026-04 (sem lacuna falsa de ciclo!)
    addTx("card-prev-cycle", "2026-03-25", "1000.00", "EXPENSE", {
      accountId: "card-1",
      accountType: "CREDIT",
      category: "shopping",
      description: "Compra ciclo anterior",
    });

    const months = [
      "2026-04",
      "2026-05",
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
    ];
    for (const [idx, ym] of months.entries()) {
      addTx(`inc-${ym}`, `${ym}-05`, "6000.00", "INCOME", {
        category: "salary",
        description: "Salário",
      });
      // Gasto variável bancário (~500/mês)
      addTx(
        `bank-var-${ym}`,
        `${ym}-12`,
        `-${480 + (idx % 2) * 40}.00`,
        "EXPENSE",
        {
          category: "groceries",
          description: `Mercado ${idx + 1}`,
        },
      );
      // Compra de cartão no ciclo (R$ 1.000/mês) + pagamento de fatura de R$ 1.000 no banco -> alinhado no ciclo!
      addTx(`card-var-${ym}`, `${ym}-15`, "1000.00", "EXPENSE", {
        accountId: "card-1",
        accountType: "CREDIT",
        category: "shopping",
        description: `Loja ${idx + 1}`,
      });
      addTx(`billpay-${ym}`, `${ym}-20`, "-1000.00", "BILL_PAYMENT", {
        description: "Pagamento de fatura",
      });
    }

    // Parcela ativa 2/6 em conta bancária (ex.: carnê/boleto parcelado) nos últimos 45 dias -> deve entrar em parcelas futuras e sair dos variáveis
    rows.push({
      id: "inst-active",
      accountId: "bank-1",
      accountType: "BANK",
      movementDate: movementDate("2026-09-25"),
      amount: "-300.00",
      currency: "BRL",
      status: "POSTED",
      classification: "EXPENSE",
      category: "shopping",
      categoryReason: null,
      operationType: null,
      transfer: false,
      original: null,
    });
    metadata.set("inst-active", {
      categoryId: "shopping",
      description: "Notebook Parcelado",
      merchantName: "Loja Tech",
      paymentMethod: "BOLETO",
      installmentNumber: 2,
      totalInstallments: 6,
      institution: "Nubank",
      institutionKey: "nubank",
    });

    const summary = summarizeIntelligence({
      flow: { rows, metadata },
      range,
      now,
      healthTarget: 6,
      observations: [],
      // Confirmação manual recente (10 dias atrás): deve SUBSTITUIR compromissos em Saúde, Obrigações e Previsão (sem somar em dobro!)
      preferences: {
        healthCommitment: "1800.00",
        healthCommitmentDate: movementDate("2026-10-05"),
      },
      connections: [
        {
          id: "conn-1",
          name: "Nubank",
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
              balance: "2000.00",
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
            // amountWithdrawal EXPLICITAMENTE ZERO: NUNCA substituir pelo saldo de R$ 9.000, mesmo marcado como IMMEDIATE!
            {
              id: "inv-zero-wd",
              name: "CDB Carência Hoje",
              balance: "9000.00",
              amountWithdrawal: "0.00",
              currency: "BRL",
              status: "ACTIVE",
              type: "FIXED_INCOME",
              availability: "AVAILABLE",
              positionDate: movementDate("2026-10-15"),
              dueDate: movementDate("2027-06-01"),
              liquidityCondition: "IMMEDIATE",
              catalogToken: "tok-1",
            },
            // amountWithdrawal parcial (1000 de 4000): conta apenas 1000 em imediata e 3000 em liquidez não confirmada!
            {
              id: "inv-partial-wd",
              name: "Fundo Parcial",
              balance: "4000.00",
              amountWithdrawal: "1000.00",
              currency: "BRL",
              status: "ACTIVE",
              type: "MUTUAL_FUND",
              availability: "AVAILABLE",
              positionDate: movementDate("2026-10-15"),
              dueDate: null,
              liquidityCondition: "IMMEDIATE",
              catalogToken: "tok-1",
            },
          ],
        },
      ],
      obligations: [],
      bills: [
        // Fatura com pagamento parcial -> saldo remanescente de R$ 700 contado em compromissos automáticos
        {
          id: "bill-next",
          accountId: "card-1",
          dueDate: movementDate("2026-10-25"),
          currency: "BRL",
          totalAmount: "1000.00",
          account: {
            name: "Cartão Principal",
            displayName: "Cartão Dia a Dia",
          },
          payments: [{ amount: "300.00", currency: "BRL" }],
        },
      ],
    });

    // 1. Substituição manual unificada: 1800 em obrigações, saúde e spendingForecast.commitmentsTotal (sem somar com automático!)
    expect(summary.obligationsForecast.total).toBe("1800");
    expect(summary.spendingForecast.commitmentsTotal).toBe("1800");
    // Desembolsos = 1800 (override) + variáveis diretos em conta (0.55*520 + 0.45*500 = 511) = 2311 -> nunca soma compras de cartão em dobro!
    expect(summary.spendingForecast.totalExpected).toBe("2311");
    // Consumo previsto separa compras de cartão + conta + parcelas
    expect(summary.spendingForecast.consumptionForecastTotal).not.toBeNull();
    expect(summary.spendingForecast.upcomingInstallmentsCount).toBe(1);
    expect(summary.spendingForecast.upcomingInstallmentsTotal).toBe("300");

    // 2. Ciclo de cartão alinhado -> SEM lacuna falsa!
    expect(summary.expenseEstimate.cardCoverageGapMonthly).toBeNull();
    expect(summary.expenseEstimate.cardCoverageGapKind).toBeNull();

    // 4. Backtest identificado explicitamente como modelo simplificado
    expect(summary.spendingForecast.backtest?.modelNote).toContain(
      "Modelo simplificado",
    );

    // 5. amountWithdrawal === 0 JAMAIS vira liquidez imediata ou resgatável; saque parcial conta apenas 1000!
    expect(summary.expenseEstimate.zeroWithdrawalInvestmentsTotal).toBe("9000");
    expect(summary.expenseEstimate.confirmedInvestmentLiquidity).toBe("1000");
    expect(summary.expenseEstimate.immediateLiquidity).toBe("3000"); // 2000 banco + 1000 parcial
    expect(summary.expenseEstimate.unknownLiquidityTotal).toBe("3000"); // 4000 - 1000

    // 7. Paridade de estornos não reconciliados e exclusões
    const reconciled = new Set(["rev-ok"]);
    expect(
      isHealthUnlinkedRefundRow(
        {
          id: "rev-ok",
          status: "POSTED",
          currency: "BRL",
          classification: "REVERSAL",
          transfer: false,
        },
        reconciled,
      ),
    ).toBe(false);
    expect(
      isHealthUnlinkedRefundRow(
        {
          id: "rev-unlinked",
          status: "POSTED",
          currency: "BRL",
          classification: "REVERSAL",
          transfer: false,
        },
        reconciled,
      ),
    ).toBe(true);
    expect(
      isHealthUnlinkedRefundRow(
        {
          id: "rev-excluded",
          selected: false,
          status: "POSTED",
          currency: "BRL",
          classification: "REVERSAL",
          transfer: false,
        },
        reconciled,
      ),
    ).toBe(false);
    expect(
      isHealthUnresolvedRow({
        status: "POSTED",
        currency: "BRL",
        classification: "UNCLASSIFIED",
        transfer: true,
      }),
    ).toBe(false);
  });
});
