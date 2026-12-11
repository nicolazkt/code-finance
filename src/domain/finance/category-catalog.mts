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
  [/^(?:ifood|ifd ifood)(?: brasil)?$/, "delivery", "ifood"],
  [/^uber (?:trip|viagem|do brasil tecnologia)$/, "ride", "uber"],
  [/^99(?:app| tecnologia| pop)$/, "ride", "99"],
  [
    /^(?:netflix|netflix com|netflix entretenimento brasil)$/,
    "subscriptions",
    "netflix",
  ],
  [/^(?:spotify|spotify ab|spotify brasil)$/, "subscriptions", "spotify"],
  [
    /^(?:drogasil|drogaraia|droga raia|raia drogasil)$/,
    "pharmacy",
    "raia-drogasil",
  ],
  [/^(?:assai|assai atacadista|atacadao)$/, "groceries", null],
] as const;

export function merchantEvidence(value: string | null | undefined) {
  const name = normalizedEvidence(value)
    ?.replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+(?:loja|filial|terminal|pedido)\s*\d{2,}$/, "")
    .replace(/\s+(?:ltda|eireli|s a)$/, "")
    .trim();
  if (
    !name ||
    !/\p{L}{3}/u.test(name) ||
    /^(?:pix|boleto|pagamento|transferencia|desconhecido|nao informado)$/u.test(
      name,
    )
  )
    return null;
  const alias = merchantAliases.find(([pattern]) => pattern.test(name));
  return { key: alias?.[2] ?? name, category: alias?.[1] ?? null };
}

export type CategoryReason =
  | "OWNER_RULE"
  | "PROVIDER_CATEGORY"
  | "EXPLICIT_OPERATION"
  | "MERCHANT"
  | "REVIEWED_PATTERN"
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
    confidence: "Confiança moderada",
  },
  EXPLICIT_OPERATION: {
    name: "Tipo de operação informado pela instituição",
    confidence: "Confiança alta",
  },
  MERCHANT: {
    name: "Estabelecimento reconhecido",
    confidence: "Confiança moderada",
  },
  REVIEWED_PATTERN: {
    name: "Estabelecimento com decisões manuais anteriores consistentes",
    confidence: "Confiança moderada",
  },
  AMBIGUOUS: {
    name: "Evidência insuficiente para sugerir uma categoria",
    confidence: "Revisão recomendada",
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
  return matched
    ? { id: matched, reason: "REVIEWED_PATTERN" }
    : { reason: "AMBIGUOUS" };
}
