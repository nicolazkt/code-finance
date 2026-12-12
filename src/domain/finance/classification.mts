import type {
  FinancialClass,
  ReviewState,
} from "../../generated/prisma/enums.mts";
import { normalizedEvidence } from "./categorization.mts";
import {
  knownProviderCategory,
  merchantEvidence,
} from "./category-catalog.mts";
import { decimal } from "./values.mts";

type Evidence = {
  amount: number | string;
  type?: string | null;
  operationType?: string | null;
  category?: string | null;
  description?: string | null;
  merchantName?: string | null;
  creditCardMetadata?: {
    installmentNumber?: number | null;
    paymentType?: string | null;
    purchaseDate?: string | null;
  } | null;
};

// Exact match against selected levels of the Pluggy category tree and their local equivalents.
const consumptionCategories = new Set([
  "services",
  "telecommunications",
  "internet",
  "mobile",
  "tv",
  "education",
  "online courses",
  "university",
  "school",
  "kindergarten",
  "wellness and fitness",
  "gyms and fitness centers",
  "sports practice",
  "wellness",
  "tickets",
  "stadiums and arenas",
  "landmarks and museums",
  "cinema, theater and concerts",
  "shopping",
  "online shopping",
  "electronics",
  "pet supplies and vet",
  "clothing",
  "kids and toys",
  "bookstore",
  "sports goods",
  "office supplies",
  "digital services",
  "gaming",
  "video streaming",
  "music streaming",
  "groceries",
  "food and drinks",
  "eating out",
  "food delivery",
  "restaurants",
  "travel",
  "airport and airlines",
  "accommodation",
  "bus tickets",
  "donations",
  "taxes",
  "income taxes",
  "taxes on investments",
  "tax on financial operations",
  "bank fees",
  "account fees",
  "wire transfer fees and atm fees",
  "credit card fees",
  "housing",
  "rent",
  "houseware",
  "urban land and building tax",
  "utilities",
  "water",
  "electricity",
  "gas",
  "healthcare",
  "dentist",
  "pharmacy",
  "optometry",
  "hospital clinics and labs",
  "transportation",
  "taxi and ride-hailing",
  "public transportation",
  "car rental",
  "bicycle",
  "automotive",
  "gas stations",
  "parking",
  "tolls and in-vehicle payment",
  "vehicle ownership taxes and fees",
  "vehicle maintenance",
  "traffic tickets",
  "insurance",
  "life insurance",
  "home insurance",
  "health insurance",
  "vehicle insurance",
  "leisure",
  "alimentacao",
  "compras",
  "farmacia",
  "mercado",
  "mercados",
  "moradia",
  "saude",
  "servicos",
  "transporte",
  "contas de consumo",
  "gastos",
  "academias e centros de fitness",
  "acomodacao",
  "agua",
  "aluguel",
  "aluguel de carros",
  "automotivo",
  "bicicleta",
  "clinicas e laboratorios hospitalares",
  "comer fora",
  "comida e bebidas",
  "compras online",
  "dentista",
  "doacoes",
  "educacao",
  "eletricidade",
  "eletronicos",
  "entrega de comida",
  "estacionamento",
  "gas",
  "habitacao",
  "impostos",
  "ingressos",
  "lazer",
  "manutencao de veiculos",
  "postos de gasolina",
  "roupas",
  "seguro",
  "servicos digitais",
  "supermercados",
  "taxas bancarias",
  "taxi e transporte por aplicativo",
  "transporte publico",
  "utilidades",
  "viagens",
]);

const incomeCategories = new Set([
  "income",
  "salary",
  "retirement",
  "entrepreneurial activities",
  "government aid",
  "non-recurring income",
  "renda",
  "salario",
  "aposentadoria",
  "atividades empreendedoras",
  "auxilio governamental",
  "renda nao recorrente",
]);
const investments = new Set([
  "investments",
  "automatic investment",
  "fixed income",
  "mutual funds",
  "variable income",
  "investimentos",
  "investimento automatico",
  "renda fixa",
  "renda variavel",
  "fundos mutuos",
]);
const ownAccountCategories = new Set([
  "same person transfer",
  "same person transfer - cash",
  "same person transfer - pix",
  "same person transfer - ted",
  "transfer - same person",
  "transferencia entre a mesma pessoa",
  "transferencia entre a mesma pessoa - dinheiro",
  "transferencia entre a mesma pessoa - pix",
  "transferencia entre a mesma pessoa - ted",
]);

const billCategories = new Set([
  "credit card payment",
  "pagamento de fatura de cartao",
]);
const expenseOperations = new Set([
  "tarifa_servicos_avulsos",
  "pacote_tarifa_servicos",
  "cartao",
]);
const investmentApplications = new Set([
  "aplic_financeira",
  "aplicacao_financeira",
  "aplicacao",
]);
const investmentRedemptions = new Set(["resgate_aplic_financeira", "resgate"]);
const incomeOperations = new Set([
  "folha_pagamento",
  "portabilidade_salario",
  "rendimento_aplic_financeira",
]);

export function movementDirection(record: Evidence, accountType: string) {
  const amount = decimal(record.amount);
  const sign =
    !amount || amount.isZero()
      ? null
      : amount.isPositive()
        ? "POSITIVE"
        : "NEGATIVE";
  const bankCredit =
    accountType === "BANK" && record.type === "CREDIT" && sign === "POSITIVE";
  const bankDebit =
    accountType === "BANK" && record.type === "DEBIT" && sign === "NEGATIVE";
  const cardDebit =
    accountType === "CREDIT" && record.type === "DEBIT" && sign === "POSITIVE";
  const cardCredit =
    accountType === "CREDIT" && record.type === "CREDIT" && sign === "NEGATIVE";
  return { sign, bankCredit, bankDebit, cardDebit, cardCredit };
}

export function classifyTransaction(
  record: Evidence,
  accountType: string,
): FinancialClass {
  const operation = normalizedEvidence(record.operationType) ?? "";
  const category = normalizedEvidence(record.category) ?? "";
  const description = normalizedEvidence(record.description) ?? "";
  const knownCategory = knownProviderCategory(record.category);
  const { bankCredit, bankDebit, cardDebit, cardCredit } = movementDirection(
    record,
    accountType,
  );
  if (!bankCredit && !bankDebit && !cardDebit && !cardCredit)
    return "UNCLASSIFIED";

  const utilityBillText =
    /\bfatura[ ._-]+(?:d[aeo] +)?(?:energia|luz|agua|esgoto|gas|internet|telefone|telefonia|celular|tv|banda larga|condominio|aluguel|vivo|claro|tim|oi|sky|net|enel|cemig|copel|cpfl|sabesp|cedae|light|comgas|sanepar|neoenergia|energisa|equatorial|celesc)\b/.test(
      description,
    );
  const reversalText =
    /(?:^|\b)(?:estorno|devolucao|reembolso)\b/.test(description) ||
    /\bpix devolvido\b/.test(description);
  const billText =
    !reversalText &&
    !utilityBillText &&
    (/^(?:pag(?:amento|to|t)?|pgto)[ ._-]+(?:(?:d[ae] +)?fatura(?: +(?:d[eo] +)?cartao)?|(?:d[eo] +)?cartao(?: +de +credito)?|antecipad[oa] +(?:(?:d[ae] +)?fatura|(?:d[eo] +)?cartao))\b/.test(
      description,
    ) ||
      /^(?:liquidacao|debito automatico)[ ._-]+(?:d[ae] +)?fatura\b/.test(
        description,
      ) ||
      /\b(?:pag(?:amento|to)?|pgto|liquidacao|debito automatico)[ ._-]+(?:d[ae] +)?fatura\b/.test(
        description,
      ));
  const cardBillCreditText =
    cardCredit &&
    !reversalText &&
    /^(?:pag(?:amento|to)?[ ._-]+(?:recebido|efetuado|antecipado)|credito[ ._-]+de[ ._-]+pagamento)\b/.test(
      description,
    );
  const investmentProduct =
    /\b(?:cdb|rdb|lci|lca|lc|tesouro direto|fundo(?:s)? de investimento|renda fixa|investimento(?:s)?|aplicacao financeira|aplicacao|aplic\b|caixinha|cofrinho|dinheiro guardado|poupanca|automatic[oa])\b/.test(
      description,
    );
  const applicationText =
    /^(?:aplicacao|aplic|guardar dinheiro)\b/.test(description) ||
    /\b(?:aplicacao|aplic\b|dinheiro guardado|caixinha|cofrinho)\b/.test(
      description,
    );
  const redemptionText =
    /^resgate\b/.test(description) || /\bresgate\b/.test(description);
  const samePersonText =
    /\b(?:mesma titularidade|mesma pessoa|entre contas proprias|conta propria)\b/.test(
      description,
    );

  if (operation === "pagamento_fatura")
    return bankDebit || cardCredit ? "BILL_PAYMENT" : "UNCLASSIFIED";
  if (operation === "estorno") return "REVERSAL";
  if (investmentApplications.has(operation))
    return bankDebit ? "INVESTMENT_APPLICATION" : "UNCLASSIFIED";
  if (investmentRedemptions.has(operation)) {
    if (bankCredit) return "INVESTMENT_REDEMPTION";
    if (bankDebit && investments.has(category) && applicationText)
      return "INVESTMENT_APPLICATION";
    return "UNCLASSIFIED";
  }
  if (incomeOperations.has(operation))
    return bankCredit ? "INCOME" : "UNCLASSIFIED";

  if (reversalText)
    return bankCredit || cardCredit ? "REVERSAL" : "UNCLASSIFIED";
  if (billText || cardBillCreditText || billCategories.has(category))
    return bankDebit || cardCredit ? "BILL_PAYMENT" : "UNCLASSIFIED";
  if (
    cardCredit &&
    /\b(?:desconto|cashback|anuidade|credito na fatura)\b/.test(description)
  )
    return "REVERSAL";
  if (
    bankDebit &&
    ((applicationText && (investmentProduct || investments.has(category))) ||
      (investments.has(category) && investmentProduct))
  )
    return "INVESTMENT_APPLICATION";
  if (
    bankCredit &&
    redemptionText &&
    (investmentProduct || investments.has(category))
  )
    return "INVESTMENT_REDEMPTION";
  if (ownAccountCategories.has(category))
    return bankCredit || bankDebit ? "INTERNAL_TRANSFER" : "UNCLASSIFIED";

  // Do not use ordinary spending signals if the source names a potentially excluded flow.
  if (
    investments.has(category) ||
    applicationText ||
    redemptionText ||
    samePersonText ||
    (/^(?:folha de pagamento|pagamento de salario|credito salario)\b/.test(
      description,
    ) &&
      !bankCredit) ||
    (!utilityBillText &&
      /^(?:estorno|devolucao|reembolso|transferencia mesma titularidade|pix mesma titularidade|pag(?:amento|to)?[ ._-]+(?:d[ae] +)?fatura)\b/.test(
        description,
      ))
  )
    return "UNCLASSIFIED";

  if (
    bankCredit &&
    (incomeCategories.has(category) ||
      knownCategory?.kind === "INCOME" ||
      /^(?:folha de pagamento|pagamento de salario|credito salario)\b/.test(
        description,
      ))
  )
    return "INCOME";

  const recognizedMerchant =
    merchantEvidence(record.merchantName)?.category ??
    merchantEvidence(record.description)?.category;

  const isBankSlipOrPayment =
    operation === "convenio_arrecadacao" ||
    operation === "boleto" ||
    category === "transfer - bank slip" ||
    /^(?:pag(?:amento|to)?\s+(?:de\s+)?(?:boleto|titulo|conta|convenio|qr\s*code|pix)|debito\s+automatico|boleto)\b/.test(
      description,
    ) ||
    (category === "transfers" &&
      /\b(?:pagamento|pagto|boleto|qr\s*code|qrcode)\b/.test(description));

  const pixCounterpartyText = description
    .replace(
      /^(?:transferencia\s+enviada\s+pelo\s+pix|transferencia\s+enviada\s+pix|transferencia\s+pix|pix\s+enviado|pix\s+transacao|pix\s+transf|envio\s+(?:de\s+)?pix|pagamento\s+pix|pix)\b[\s\-:./]*/,
      "",
    )
    .trim();

  const isPragmaticThirdPartyPix =
    (operation === "pix" ||
      category === "transfer - pix" ||
      /\b(?:pix|qr\s*code|qrcode)\b/.test(description)) &&
    operation !== "transferencia_mesma_instituicao" &&
    Boolean(
      recognizedMerchant ||
      /\b(?:qr\s*code|qrcode|compra|pagamento|pagto)\b/.test(description) ||
      (pixCounterpartyText !== description &&
        /[a-z]{3,}/.test(pixCounterpartyText)),
    );

  if (
    bankDebit &&
    (expenseOperations.has(operation) ||
      consumptionCategories.has(category) ||
      knownCategory?.kind === "EXPENSE" ||
      Boolean(recognizedMerchant) ||
      isBankSlipOrPayment ||
      isPragmaticThirdPartyPix)
  )
    return "EXPENSE";
  if (
    cardDebit &&
    operation !== "cashback" &&
    (operation === "tarifa" ||
      consumptionCategories.has(category) ||
      knownCategory?.kind === "EXPENSE" ||
      Boolean(recognizedMerchant) ||
      normalizedEvidence(record.merchantName) ||
      (record.creditCardMetadata?.installmentNumber ?? 0) > 0 ||
      record.creditCardMetadata?.purchaseDate ||
      record.creditCardMetadata?.paymentType === "SINGLE" ||
      record.creditCardMetadata?.paymentType === "INSTALLMENT")
  )
    return "EXPENSE";

  return "UNCLASSIFIED";
}

export function isProviderBillPayment(
  operationType: string | null,
  inferred: FinancialClass,
) {
  return (
    inferred === "BILL_PAYMENT" ||
    normalizedEvidence(operationType) === "pagamento_fatura"
  );
}

export function compatibleRuleClassification(
  target: FinancialClass,
  inferred: FinancialClass,
  direction: ReturnType<typeof movementDirection>,
  operationType: string | null,
) {
  if (isProviderBillPayment(operationType, inferred)) return false;
  if (
    inferred !== "UNCLASSIFIED" &&
    inferred !== "EXPENSE" &&
    inferred !== "INCOME"
  )
    return target === inferred;
  const { sign, bankCredit, bankDebit, cardCredit, cardDebit } = direction;
  switch (target) {
    case "INCOME":
    case "INVESTMENT_REDEMPTION":
      return bankCredit;
    case "EXPENSE":
      return bankDebit || cardDebit;
    case "INTERNAL_TRANSFER":
      return bankDebit || bankCredit;
    case "BILL_PAYMENT":
      return bankDebit || cardCredit;
    case "INVESTMENT_APPLICATION":
      return bankDebit;
    case "REVERSAL":
      return bankCredit || cardCredit;
    case "ADJUSTMENT":
      return !!sign;
    case "UNCLASSIFIED":
      return true;
  }
}

export function classificationReview(
  classification: FinancialClass,
): ReviewState {
  return classification === "UNCLASSIFIED" ||
    classification === "REVERSAL" ||
    classification === "INTERNAL_TRANSFER"
    ? "PENDING"
    : "CLASSIFIED";
}
