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
    planned:
      "A listagem, os filtros e a classificação de transações serão disponibilizados em uma próxima etapa.",
  },
  {
    href: "/app/contas",
    segment: "contas",
    label: "Contas",
    icon: Landmark,
    description: "Acompanhe as contas e conexões registradas na sua instância.",
    planned:
      "Detalhes de contas e o gerenciamento de conexões serão disponibilizados em uma próxima etapa.",
  },
  {
    href: "/app/cartoes",
    segment: "cartoes",
    label: "Cartões",
    icon: CreditCard,
    description: "Acompanhe seus cartões e faturas.",
    planned:
      "A consulta a compras, faturas e pagamentos será disponibilizada em uma próxima etapa.",
  },
  {
    href: "/app/investimentos",
    segment: "investimentos",
    label: "Investimentos",
    icon: ChartNoAxesCombined,
    description: "Acompanhe suas posições e movimentações de investimento.",
    planned:
      "A consulta a posições, aplicações e resgates será disponibilizada em uma próxima etapa.",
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

export type Destination =
  | typeof overviewDestination
  | (typeof moduleDestinations)[number]
  | typeof settingsDestination;

const mobilePaths = new Set<string>([
  "/app/transacoes",
  "/app/cartoes",
  "/app/investimentos",
]);

export const mobileDestinations = [
  overviewDestination,
  ...moduleDestinations.filter(({ href }) => mobilePaths.has(href)),
];

export const moreDestinations = [
  ...moduleDestinations.filter(({ href }) => !mobilePaths.has(href)),
  settingsDestination,
];
