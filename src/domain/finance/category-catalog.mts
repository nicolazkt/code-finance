export const categoryColors = [
  "blue",
  "teal",
  "green",
  "amber",
  "coral",
  "purple",
  "slate",
] as const;
export const categoryIcons = [
  "tag",
  "food",
  "cart",
  "car",
  "fuel",
  "home",
  "heart",
  "school",
  "bag",
  "music",
  "play",
  "plane",
  "wallet",
  "landmark",
  "paw",
  "tools",
  "gift",
] as const;

type CatalogEntry = {
  key: string;
  name: string;
  kind: "INCOME" | "EXPENSE";
  color: (typeof categoryColors)[number];
  icon: (typeof categoryIcons)[number];
  parent?: string;
  source?: readonly string[];
};

export const categoryCatalog: readonly CatalogEntry[] = [
  {
    key: "food",
    name: "Alimentação",
    kind: "EXPENSE",
    color: "amber",
    icon: "food",
    source: ["Food and drinks", "Comida e bebidas"],
  },
  {
    key: "groceries",
    name: "Supermercado",
    kind: "EXPENSE",
    color: "teal",
    icon: "cart",
    parent: "food",
    source: [
      "Groceries",
      "Mercado",
      "Mercados",
      "Supermercados",
      "Supermercado",
    ],
  },
  {
    key: "restaurants",
    name: "Restaurantes",
    kind: "EXPENSE",
    color: "amber",
    icon: "food",
    parent: "food",
    source: ["Restaurants", "Eating out", "Comer fora", "Restaurantes"],
  },
  {
    key: "delivery",
    name: "Delivery",
    kind: "EXPENSE",
    color: "coral",
    icon: "food",
    parent: "food",
    source: ["Food delivery", "Entrega de comida"],
  },
  {
    key: "transport",
    name: "Transporte",
    kind: "EXPENSE",
    color: "blue",
    icon: "car",
    source: [
      "Transportation",
      "Automotive",
      "Automotivo",
      "Parking",
      "Estacionamento",
      "Tolls and in-vehicle payment",
      "Car rental",
      "Aluguel de carros",
      "Vehicle maintenance",
      "Manutenção de veículos",
      "Bicycle",
      "Bicicleta",
    ],
  },
  {
    key: "ride",
    name: "Corridas por aplicativo",
    kind: "EXPENSE",
    color: "blue",
    icon: "car",
    parent: "transport",
    source: ["Taxi and ride-hailing", "Táxi e transporte por aplicativo"],
  },
  {
    key: "public-transport",
    name: "Transporte público",
    kind: "EXPENSE",
    color: "teal",
    icon: "car",
    parent: "transport",
    source: ["Public transportation"],
  },
  {
    key: "fuel",
    name: "Combustível",
    kind: "EXPENSE",
    color: "amber",
    icon: "fuel",
    parent: "transport",
    source: ["Gas stations", "Postos de gasolina"],
  },
  {
    key: "housing",
    name: "Moradia",
    kind: "EXPENSE",
    color: "purple",
    icon: "home",
    source: [
      "Housing",
      "Habitação",
      "Rent",
      "Aluguel",
      "Houseware",
      "Home insurance",
    ],
  },
  {
    key: "utilities",
    name: "Contas da casa",
    kind: "EXPENSE",
    color: "blue",
    icon: "home",
    parent: "housing",
    source: [
      "Utilities",
      "Utilidades",
      "Contas de consumo",
      "Water",
      "Água",
      "Electricity",
      "Eletricidade",
      "Gas",
      "Gás",
    ],
  },
  {
    key: "health",
    name: "Saúde",
    kind: "EXPENSE",
    color: "coral",
    icon: "heart",
    source: [
      "Healthcare",
      "Health insurance",
      "Dentist",
      "Dentista",
      "Optometry",
      "Hospital clinics and labs",
      "Clínicas e laboratórios hospitalares",
      "Wellness and fitness",
      "Academias e centros de fitness",
      "Gyms and fitness centers",
      "Sports practice",
      "Wellness",
    ],
  },
  {
    key: "pharmacy",
    name: "Farmácia",
    kind: "EXPENSE",
    color: "coral",
    icon: "heart",
    parent: "health",
    source: ["Pharmacy", "Drogaria"],
  },
  {
    key: "education",
    name: "Educação",
    kind: "EXPENSE",
    color: "purple",
    icon: "school",
    source: [
      "Education",
      "Online courses",
      "University",
      "School",
      "Kindergarten",
      "Cursos online",
      "Universidade",
      "Escola",
    ],
  },
  {
    key: "shopping",
    name: "Compras",
    kind: "EXPENSE",
    color: "purple",
    icon: "bag",
    source: [
      "Shopping",
      "Online shopping",
      "Compras online",
      "Electronics",
      "Eletrônicos",
      "Clothing",
      "Roupas",
      "Kids and toys",
      "Bookstore",
      "Sports goods",
      "Office supplies",
    ],
  },
  {
    key: "pets",
    name: "Pets",
    kind: "EXPENSE",
    color: "amber",
    icon: "paw",
    parent: "shopping",
    source: ["Pet supplies and vet", "Pet shop e veterinário"],
  },
  {
    key: "leisure",
    name: "Lazer",
    kind: "EXPENSE",
    color: "coral",
    icon: "music",
    source: [
      "Leisure",
      "Tickets",
      "Ingressos",
      "Stadiums and arenas",
      "Landmarks and museums",
      "Cinema, theater and concerts",
      "Gaming",
    ],
  },
  {
    key: "subscriptions",
    name: "Assinaturas",
    kind: "EXPENSE",
    color: "purple",
    icon: "play",
    source: [
      "Video streaming",
      "Music streaming",
      "Streaming de vídeo",
      "Streaming de música",
    ],
  },
  {
    key: "travel",
    name: "Viagens",
    kind: "EXPENSE",
    color: "teal",
    icon: "plane",
    source: [
      "Travel",
      "Airport and airlines",
      "Accommodation",
      "Acomodação",
      "Bus tickets",
      "Mileage programs",
    ],
  },
  {
    key: "services",
    name: "Serviços",
    kind: "EXPENSE",
    color: "slate",
    icon: "tools",
    source: [
      "Services",
      "Digital services",
      "Serviços digitais",
      "Insurance",
      "Seguro",
      "Life insurance",
      "Vehicle insurance",
    ],
  },
  {
    key: "telecom",
    name: "Internet e telefonia",
    kind: "EXPENSE",
    color: "blue",
    icon: "tools",
    parent: "services",
    source: [
      "Telecommunications",
      "Internet",
      "Mobile",
      "TV",
      "Telecomunicações",
    ],
  },
  {
    key: "taxes",
    name: "Tributos e tarifas",
    kind: "EXPENSE",
    color: "slate",
    icon: "landmark",
    source: [
      "Taxes",
      "Impostos",
      "Income taxes",
      "Taxes on investments",
      "Tax on financial operations",
      "Urban land and building tax",
      "Vehicle ownership taxes and fees",
      "Traffic tickets",
      "Bank fees",
      "Taxas bancárias",
      "Account fees",
      "Wire transfer fees and ATM fees",
      "Credit card fees",
    ],
  },
  {
    key: "donations",
    name: "Doações",
    kind: "EXPENSE",
    color: "teal",
    icon: "gift",
    source: ["Donations"],
  },
  {
    key: "other-expenses",
    name: "Outros gastos",
    kind: "EXPENSE",
    color: "slate",
    icon: "tag",
    source: ["Other expenses", "Outros gastos"],
  },
  {
    key: "third-party-payments",
    name: "Pagamentos a terceiros",
    kind: "EXPENSE",
    color: "slate",
    icon: "wallet",
    parent: "other-expenses",
    source: ["Third party payments", "Pagamentos a terceiros"],
  },
  {
    key: "income",
    name: "Renda",
    kind: "INCOME",
    color: "green",
    icon: "wallet",
    source: ["Income", "Non-recurring income", "Renda não recorrente"],
  },
  {
    key: "salary",
    name: "Salário",
    kind: "INCOME",
    color: "green",
    icon: "wallet",
    parent: "income",
    source: ["Salary"],
  },
  {
    key: "business",
    name: "Trabalho autônomo",
    kind: "INCOME",
    color: "teal",
    icon: "wallet",
    parent: "income",
    source: ["Entrepreneurial activities", "Atividades empreendedoras"],
  },
  {
    key: "benefits",
    name: "Benefícios e aposentadoria",
    kind: "INCOME",
    color: "green",
    icon: "wallet",
    parent: "income",
    source: [
      "Retirement",
      "Aposentadoria",
      "Government aid",
      "Auxílio governamental",
    ],
  },
  {
    key: "investment-income",
    name: "Rendimentos de investimentos",
    kind: "INCOME",
    color: "green",
    icon: "landmark",
    parent: "income",
    source: ["Proceeds interests and dividends", "Juros e dividendos"],
  },
];

export function normalizedEvidence(value: string | null | undefined) {
  return value
    ?.normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .trim()
    .replace(/\s+/g, " ");
}

const sourceCategory = new Map(
  categoryCatalog.flatMap((category) =>
    [category.name, ...(category.source ?? [])].map(
      (name) => [normalizedEvidence(name), category] as const,
    ),
  ),
);

export function knownProviderCategory(source: string | null | undefined) {
  return sourceCategory.get(normalizedEvidence(source));
}

const merchantAliases = [
  [
    /\b(?:ifood|ifd(?:\s+ifood)?|rappi|aiqfome|ze delivery|uber eats)\b/,
    "delivery",
    "ifood-delivery",
  ],
  [
    /\b(?:uber\s*(?:trip|viagem|do brasil|eats)?|99(?:app|pop|\s*pop|\s*tecnologia|\s*food)?|indrive|cabify)\b/,
    "ride",
    "ride-app",
  ],
  [
    /\b(?:netflix|spotify|disney\s*plus|disney|hbo\s*max|max\s+streaming|amazon\s+prime|prime\s+video|apple\s+com\s+bill|icloud|google\s+one|youtube\s+(?:premium|music)|globoplay|paramount|chatgpt|openai|anthropic|claude|github|notion|adobe|microsoft\s+365|gympass|wellhub|totalpass)\b/,
    "subscriptions",
    null,
  ],
  [
    /\b(?:drogasil|drogaraia|droga\s+raia|raia\s+drogasil|drogaria\s+sao\s+paulo|pacheco|pague\s+menos|panvel|ultrafarma|drogaria\s+venancio|farmacia|drogaria)\b/,
    "pharmacy",
    null,
  ],
  [
    /\b(?:assai|atacadao|carrefour|pao\s+de\s+acucar|extra\s+mercado|dia\s+supermercado|sams\s+club|zaffari|sonda|oba\s+hortifruti|hortifruti|angeloni|supermercado|hipermercado|mercadinho)\b/,
    "groceries",
    null,
  ],
  [
    /\b(?:shell|ipiranga|petrobras|br\s+mania|auto\s+posto|posto\s+(?:de\s+)?(?:combustivel|gasolina)|ale\s+combustiveis)\b/,
    "fuel",
    null,
  ],
  [
    /\b(?:vivo|claro|tim\s+brasil|tim\s+celular|oi\s+fibra|starlink)\b/,
    "telecom",
    null,
  ],
  [
    /\b(?:mcdonalds|burger\s+king|starbucks|outback|madero|coco\s+bambu|subway|habibs|padaria|lanchonete|pizzaria|cafeteria|restaurante)\b/,
    "restaurants",
    null,
  ],
  [
    /\b(?:amazon(?:\s+com|\s+br)?|mercado\s*livre|shopee|magalu|magazine\s+luiza|americanas|casas\s+bahia|shein|renner|riachuelo|zara|centauro|decathlon|kabum|leroy\s+merlin|kalunga)\b/,
    "shopping",
    null,
  ],
  [
    /\b(?:unimed|amil|bradesco\s+saude|sulamerica|fleury|dasa|lavoisier|smart\s*fit|bluefit|bio\s+ritmo)\b/,
    "health",
    null,
  ],
  [
    /\b(?:latam|gol\s+linhas|azul\s+linhas|decolar|booking|airbnb|clickbus|buser)\b/,
    "travel",
    null,
  ],
  [
    /\b(?:enel|sabesp|comgas|cpfl|cemig|copel|equatorial|neoenergia|sanepar|condominio)\b/,
    "utilities",
    null,
  ],
] as const;

const canonicalBrandKeys: readonly [RegExp, string][] = [
  [/\b(?:ifood|ifd)\b/, "ifood"],
  [/\buber\s+eats\b/, "uber-eats"],
  [/\buber\b/, "uber"],
  [/\b99(?:app|pop|\s*pop|\s*tecnologia|\s*food)?\b/, "99"],
  [/\bnetflix\b/, "netflix"],
  [/\bspotify\b/, "spotify"],
  [/\b(?:drogasil|drogaraia|droga\s+raia|raia\s+drogasil)\b/, "raia-drogasil"],
  [/\bmercado\s*livre\b/, "mercado-livre"],
  [/\bamazon\s+prime\b/, "amazon-prime"],
  [/\bamazon\b/, "amazon"],
];

const statementNoisePrefix =
  /^(?:(?:reembolso|estorno|devolucao)(?:\s+(?:de|do|da))?\s+|(?:pix\s+(?:enviado|recebido|qr\s*code|qrcode|transferencia)|transferencia\s+(?:enviada|recebida)(?:\s+pelo\s+pix)?|pagamento(?:\s+de)?\s+(?:pix|boleto|titulo|conta)|compra\s+(?:no\s+)?(?:debito|credito|cartao)|pagto|pgto|pag|mp|ifd|ebw|dl)\s*[-*:.]?\s*)+/;

export function merchantEvidence(value: string | null | undefined) {
  const cleaned = normalizedEvidence(value)
    ?.replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+(?:loja|filial|terminal|pedido|parcela|parc)\s*\d+$/u, "")
    .replace(/\s+(?:ltda|eireli|me|epp|s a)$/u, "")
    .trim();
  if (!cleaned) return null;
  const stripped = cleaned.replace(statementNoisePrefix, "").trim();
  const candidate = stripped || cleaned;
  // Allow short numeric brand names like "99" when explicitly recognized
  const isKnownShortBrand = /^99(?:\b|\s)/.test(candidate);
  if (
    (!isKnownShortBrand && !/\p{L}{3}/u.test(candidate)) ||
    /^(?:pix|boleto|pagamento|transferencia|desconhecido|nao informado|compra|debito|credito|outros)$/u.test(
      candidate,
    )
  )
    return null;

  const alias = merchantAliases.find(
    ([pattern]) => pattern.test(candidate) || pattern.test(cleaned),
  );
  const brandKey = canonicalBrandKeys.find(
    ([pattern]) => pattern.test(candidate) || pattern.test(cleaned),
  )?.[1];
  return {
    key: brandKey ?? alias?.[2] ?? candidate,
    category: alias?.[1] ?? null,
  };
}

export type CategoryReason =
  | "OWNER_RULE"
  | "PROVIDER_CATEGORY"
  | "EXPLICIT_OPERATION"
  | "MERCHANT"
  | "REVIEWED_PATTERN"
  | "PROVISIONAL_PIX"
  | "PROVISIONAL_GENERIC"
  | "AMBIGUOUS";

const categoryReasons: Record<
  CategoryReason,
  { name: string; confidence: string }
> = {
  OWNER_RULE: {
    name: "Critérios da regra personalizada atendidos",
    confidence: "Regra do proprietário",
  },
  PROVIDER_CATEGORY: {
    name: "Categoria original reconhecida no catálogo",
    confidence: "Automática",
  },
  EXPLICIT_OPERATION: {
    name: "Tipo de operação informado pela instituição",
    confidence: "Automática",
  },
  MERCHANT: {
    name: "Estabelecimento reconhecido",
    confidence: "Automática",
  },
  REVIEWED_PATTERN: {
    name: "Estabelecimento com decisões manuais anteriores consistentes",
    confidence: "Automática",
  },
  PROVISIONAL_PIX: {
    name: "PIX ou pagamento a terceiro classificado provisoriamente",
    confidence: "Provisória",
  },
  PROVISIONAL_GENERIC: {
    name: "Pagamento classificado em categoria genérica provisória",
    confidence: "Provisória",
  },
  AMBIGUOUS: {
    name: "Evidência insuficiente para sugerir uma categoria",
    confidence: "Precisa de atenção",
  },
};

export function categoryReasonLabel(reason: string | null) {
  return reason && Object.hasOwn(categoryReasons, reason)
    ? categoryReasons[reason as CategoryReason]
    : null;
}

type CategoryObservation = {
  merchantName: string | null;
  description: string | null;
  classification: string;
  categoryId: string | null;
};

function merchantPattern(row: Omit<CategoryObservation, "categoryId">) {
  const merchant = merchantEvidence(row.merchantName);
  const descriptor = merchantEvidence(row.description);
  const key = merchant?.key ?? (descriptor?.category ? descriptor.key : null);
  return key ? `${row.classification}:${key}` : null;
}

export function reviewedCategoryPatterns(rows: readonly CategoryObservation[]) {
  const patterns = new Map<
    string,
    { categoryId: string | null; count: number; contested: boolean }
  >();
  for (const row of rows) {
    const key = merchantPattern(row);
    if (!key) continue;
    const prior = patterns.get(key);
    if (!prior) {
      patterns.set(key, {
        categoryId: row.categoryId,
        count: 1,
        contested: false,
      });
    } else {
      prior.count += 1;
      prior.contested ||= prior.categoryId !== row.categoryId;
    }
  }
  return new Map(
    [...patterns].flatMap(([key, { categoryId, count, contested }]) =>
      categoryId && count >= 2 && !contested
        ? [[key, categoryId] as const]
        : [],
    ),
  );
}

export function automaticCategorySuggestion(
  evidence: Omit<CategoryObservation, "categoryId"> & {
    category: string | null;
    operationType: string | null;
  },
  catalog: ReadonlyMap<string, string>,
  reviewed: ReadonlyMap<string, string>,
): { id?: string; reason: CategoryReason | null } {
  const { classification, category, operationType } = evidence;
  if (classification === "UNCLASSIFIED") return { reason: "AMBIGUOUS" };

  // Suggest recognized merchant category for refunds/reversals so the user
  // sees the right category (e.g. REEMBOLSO 99 -> Corridas por aplicativo).
  if (classification === "REVERSAL") {
    const refundMerchant =
      merchantEvidence(evidence.merchantName)?.category ??
      merchantEvidence(evidence.description)?.category;
    if (refundMerchant && catalog.has(refundMerchant)) {
      return { id: catalog.get(refundMerchant), reason: "MERCHANT" };
    }
    const provider = knownProviderCategory(category);
    if (provider && provider.kind === "EXPENSE" && catalog.has(provider.key)) {
      return { id: catalog.get(provider.key), reason: "PROVIDER_CATEGORY" };
    }
    return { reason: null };
  }

  if (classification !== "EXPENSE" && classification !== "INCOME")
    return { reason: null };
  const operation = normalizedEvidence(operationType);
  const structured =
    classification === "INCOME" &&
    (operation === "folha_pagamento" || operation === "portabilidade_salario")
      ? "salary"
      : classification === "INCOME" &&
          operation === "rendimento_aplic_financeira"
        ? "investment-income"
        : classification === "EXPENSE" &&
            (operation === "tarifa" ||
              operation === "pacote_tarifa_servicos" ||
              operation === "tarifa_servicos_avulsos" ||
              operation === "encargos_juros_cheque_especial")
          ? "taxes"
          : classification === "EXPENSE" && operation === "convenio_arrecadacao"
            ? "utilities"
            : null;
  if (structured && catalog.has(structured)) {
    return { id: catalog.get(structured), reason: "EXPLICIT_OPERATION" };
  }
  const provider = knownProviderCategory(category);
  if (provider && provider.kind !== classification)
    return { reason: "AMBIGUOUS" };
  const merchant =
    classification === "EXPENSE"
      ? (merchantEvidence(evidence.merchantName)?.category ??
        merchantEvidence(evidence.description)?.category)
      : null;
  // Prefer a specific known establishment to its generic provider category.
  const merchantCategory = categoryCatalog.find(({ key }) => key === merchant);
  if (
    merchant &&
    catalog.has(merchant) &&
    (!provider || provider.key === merchantCategory?.parent)
  ) {
    return { id: catalog.get(merchant), reason: "MERCHANT" };
  }
  if (provider && catalog.has(provider.key)) {
    return { id: catalog.get(provider.key), reason: "PROVIDER_CATEGORY" };
  }
  const key = merchantPattern(evidence);
  const matched = key && reviewed.get(key);
  if (matched) return { id: matched, reason: "REVIEWED_PATTERN" };

  // Pragmatic provisional generic category for classified outgoing PIX / boletos
  if (classification === "EXPENSE") {
    const catNorm = normalizedEvidence(category) ?? "";
    const descNorm = normalizedEvidence(evidence.description) ?? "";
    const isPix =
      operation === "pix" ||
      catNorm === "transfer - pix" ||
      /\bpix\b/.test(descNorm);
    if (isPix) {
      const target = catalog.has("third-party-payments")
        ? "third-party-payments"
        : catalog.has("other-expenses")
          ? "other-expenses"
          : null;
      if (target) return { id: catalog.get(target), reason: "PROVISIONAL_PIX" };
    }
    const isGenericPayment =
      operation === "boleto" ||
      catNorm === "transfer - bank slip" ||
      catNorm === "transfers" ||
      /\b(?:boleto|pag(?:amento|to)|debito automatico)\b/.test(descNorm);
    if (isGenericPayment && catalog.has("other-expenses")) {
      return {
        id: catalog.get("other-expenses"),
        reason: "PROVISIONAL_GENERIC",
      };
    }
  }

  return { reason: "AMBIGUOUS" };
}
