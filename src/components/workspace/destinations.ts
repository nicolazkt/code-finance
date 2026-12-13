import {
  ArrowLeftRight,
  ChartNoAxesCombined,
  CreditCard,
  Files,
  Flag,
  Landmark,
  LayoutDashboard,
  PieChart,
  Repeat,
  Settings,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Tags,
} from "lucide-react";

export const overviewDestination = {
  href: "/app",
  label: "Visão geral",
  icon: LayoutDashboard,
} as const;

export const moduleDestinations = [
  {
    href: "/app/transacoes",
    segment: "transacoes",
    label: "Transações",
    icon: ArrowLeftRight,
    description: "Consulte e organize suas movimentações financeiras.",
  },
  {
    href: "/app/contas",
    segment: "contas",
    label: "Contas",
    icon: Landmark,
    description: "Acompanhe as contas e conexões registradas na sua instância.",
  },
  {
    href: "/app/cartoes",
    segment: "cartoes",
    label: "Cartões",
    icon: CreditCard,
    description: "Acompanhe seus cartões e faturas.",
  },
  {
    href: "/app/investimentos",
    segment: "investimentos",
    label: "Investimentos",
    icon: ChartNoAxesCombined,
    description: "Acompanhe suas posições e movimentações de investimento.",
  },
  {
    href: "/app/assinaturas",
    segment: "assinaturas",
    label: "Assinaturas",
    icon: Repeat,
    description:
      "Acompanhe assinaturas digitais, serviços recorrentes e próximas cobranças.",
  },
  {
    href: "/app/orcamentos",
    segment: "orcamentos",
    label: "Orçamentos",
    icon: PieChart,
    description: "Organize limites mensais de gastos gerais e por categoria.",
  },
  {
    href: "/app/metas",
    segment: "metas",
    label: "Metas",
    icon: Flag,
    description: "Planeje seus objetivos financeiros e acompanhe seus aportes.",
  },
  {
    href: "/app/relatorios",
    segment: "relatorios",
    label: "Relatórios",
    icon: Files,
    description: "Consulte análises consolidadas e exporte dados em CSV.",
  },
] as const;

export const settingsDestination = {
  href: "/app/configuracoes",
  label: "Configurações",
  icon: Settings,
} as const;

const insights = {
  href: "/app/insights",
  label: "Inteligência financeira",
  icon: Sparkles,
};
const healthNav = {
  href: "/app/saude",
  label: "Saúde financeira",
  icon: Sparkles,
};
const nanceNav = {
  href: "/app/nance",
  label: "Nance AI",
  icon: Sparkles,
};
const finance = [
  moduleDestinations[0],
  { href: "/app/receitas", label: "Receitas", icon: TrendingUp },
  { href: "/app/despesas", label: "Despesas", icon: TrendingDown },
  { href: "/app/transacoes/categorias", label: "Categorias", icon: Tags },
  ...moduleDestinations.slice(1, 4),
];
const planning = [...moduleDestinations.slice(4, 8)];
export const destinationGroups = [
  { label: "Principal", items: [overviewDestination, insights] },
  { label: "Finanças", items: finance },
  { label: "Planejamento", items: planning },
  { label: "Preferências", items: [settingsDestination] },
];
export type Destination = (typeof destinationGroups)[number]["items"][number];

const mobilePaths = new Set<string>([
  "/app/transacoes",
  "/app/cartoes",
  "/app/investimentos",
]);

export const mobileDestinations = [
  overviewDestination,
  ...finance.filter(({ href }) => mobilePaths.has(href)),
];

export const moreDestinations = [
  insights,
  healthNav,
  nanceNav,
  ...planning,
  ...finance.filter(({ href }) => !mobilePaths.has(href)),
  settingsDestination,
];
