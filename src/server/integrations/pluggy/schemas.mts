import { z } from "zod";

const id = z.string().min(1);
const text = z.string().nullish();
const number = z.number().nullish();
const flag = z.boolean().nullish();
export const date = z.union([
  z.iso.date(),
  z.iso.datetime({ local: true, offset: true }),
]);
const optionalDate = date.nullish();

export const authResponse = z.object({ apiKey: z.string().min(1) });
export const itemSchema = z.object({
  id,
  status: z.string().min(1),
  executionStatus: text,
  lastUpdatedAt: optionalDate,
  consentExpiresAt: optionalDate,
  resourcesCollectedAt: optionalDate,
  hasResourcesPendingAuthorization: flag,
  products: z.array(z.string()).nullish(),
  connector: z
    .object({
      id: number,
      name: text,
      type: text,
      products: z.array(z.string()).nullish(),
      productCoverage: z.array(z.string()).nullish(),
    })
    .nullish(),
  error: z.object({ code: text }).nullish(),
});

export const resourceSchema = z.object({
  resourceId: id,
  type: z.string(),
  status: z.string(),
});

export const accountSchema = z.object({
  id,
  itemId: text,
  type: z.string().min(1),
  subtype: text,
  currencyCode: text,
  balance: number,
  number: text,
  name: text,
  owner: text,
  taxNumber: text,
  bankData: z
    .object({
      transferNumber: text,
      closingBalance: number,
      automaticallyInvestedBalance: number,
      overdraftContractedLimit: number,
      overdraftUsedLimit: number,
      unarrangedOverdraftAmount: number,
      hasReservedBalance: flag,
    })
    .nullish(),
  creditData: z
    .object({
      brand: text,
      status: text,
      holderType: text,
      balanceCloseDate: optionalDate,
      balanceDueDate: optionalDate,
      creditLimit: number,
      availableCreditLimit: number,
      balanceForeignCurrency: number,
      minimumPayment: number,
      isLimitFlexible: flag,
    })
    .nullish(),
});

const participant = z
  .object({
    name: text,
    documentNumber: z.object({ type: text, value: text }).nullish(),
    accountNumber: text,
    branchNumber: text,
    routingNumber: text,
    routingNumberISPB: text,
  })
  .nullish();

const billPeriod = z
  .string()
  .regex(/^\d{4}-(?:0[1-9]|1[0-2])$/)
  .describe("year-month string (YYYY-MM)");

export const transactionSchema = z.object({
  id,
  accountId: text,
  date,
  createdAt: z.iso.datetime({ offset: true }).optional(),
  updatedAt: z.iso.datetime({ offset: true }).optional(),
  amount: z.number(),
  amountInAccountCurrency: number,
  balance: number,
  description: text,
  currencyCode: text,
  category: text,
  categoryId: text,
  merchant: z.object({ name: text }).nullish(),
  status: text,
  type: text,
  operationType: text,
  providerId: text,
  providerCode: text,
  paymentData: z
    .object({
      paymentMethod: text,
      referenceNumber: text,
      receiverReferenceId: text,
      payer: participant,
      receiver: participant,
    })
    .nullish(),
  creditCardMetadata: z
    .object({
      billId: text,
      installmentNumber: number,
      totalInstallments: number,
      totalAmount: number,
      purchaseDate: optionalDate,
      billPostDate: optionalDate,
      billForecastDate: billPeriod.nullish(),
      transactionDateTime: optionalDate,
      paymentType: text,
      cardNumber: text,
    })
    .nullish(),
});

export const billSchema = z.object({
  id,
  dueDate: optionalDate,
  billClosingDate: optionalDate,
  totalAmount: number,
  totalAmountCurrencyCode: text,
  minimumPaymentAmount: number,
  allowsInstallments: flag,
  payments: z
    .array(
      z.object({
        id,
        valueType: text,
        paymentDate: optionalDate,
        paymentMode: text,
        amount: number,
        currencyCode: text,
      }),
    )
    .nullish(),
});

export const investmentSchema = z.object({
  id,
  itemId: text,
  type: z.string().min(1),
  subtype: text,
  name: text,
  currencyCode: text,
  date: optionalDate,
  dueDate: optionalDate,
  issueDate: optionalDate,
  purchaseDate: optionalDate,
  amount: number,
  balance: number,
  quantity: number,
  value: number,
  amountOriginal: number,
  amountProfit: number,
  amountWithdrawal: number,
  annualRate: number,
  lastMonthRate: number,
  lastTwelveMonthsRate: number,
  fixedAnnualRate: number,
  rate: number,
  rateType: text,
  issuer: text,
  institution: z.object({ name: text, number: text }).nullish(),
  status: text,
});

export const investmentTransactionSchema = z.object({
  id,
  type: z.string().min(1),
  movementType: text,
  date,
  tradeDate: optionalDate,
  amount: number,
  netAmount: number,
  value: number,
  quantity: number,
  agreedRate: number,
  indexerPercentage: number,
});

export type Item = z.infer<typeof itemSchema>;
export type Transaction = z.infer<typeof transactionSchema>;
