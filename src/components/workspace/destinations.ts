import {
  ArrowLeftRight,
  ChartNoAxesCombined,
  CreditCard,
  Files,
  Flag,
  Landmark,
  LayoutDashboard,
  PieChart,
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
    href: "/app/orcamentos",
    segment: "orcamentos",
    label: "Orçamentos",
    icon: PieChart,
    description: "Organize limites de gastos por período e categoria.",
    planned:
      "A criação de orçamentos e o acompanhamento do consumo serão disponibilizados em uma próxima etapa.",
  },
  {
    href: "/app/metas",
    segment: "metas",
    label: "Metas",
    icon: Flag,
    description: "Planeje seus objetivos financeiros.",
    planned:
      "A criação de metas e o acompanhamento do progresso serão disponibilizados em uma próxima etapa.",
  },
  {
    href: "/app/relatorios",
    segment: "relatorios",
    label: "Relatórios",
    icon: Files,
    description: "Consulte seus resultados por período.",
    planned:
      "Relatórios consolidados e exportações serão disponibilizados em uma próxima etapa.",
  },
] as const;

export const settingsDestination = {
  href: "/app/configuracoes",
  label: "Configurações",
  icon: Settings,
} as const;

const insights = { href: "/app/insights", label: "Insights", icon: Sparkles };
const finance = [
  moduleDestinations[0],
  { href: "/app/receitas", label: "Receitas", icon: TrendingUp },
  { href: "/app/despesas", label: "Despesas", icon: TrendingDown },
  { href: "/app/transacoes/categorias", label: "Categorias", icon: Tags },
  ...moduleDestinations.slice(1, 4),
];
export const destinationGroups = [
  { label: "Principal", items: [overviewDestination, insights] },
  { label: "Finanças", items: finance },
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
  ...finance.filter(({ href }) => !mobilePaths.has(href)),
  settingsDestination,
];
