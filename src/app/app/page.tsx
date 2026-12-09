import type { Metadata } from "next";
import { Activity, ArrowDownUp, ChartColumn, ChartPie } from "lucide-react";
import { ConnectionsOverview } from "@/components/workspace/connections-overview";
import { PageHeading } from "@/components/workspace/page-parts";
import { loadAuthenticatedOverview } from "@/server/auth/access";

export const metadata: Metadata = { title: "Visão geral | Code Finance" };

const plannedViews = [
  {
    title: "Evolução patrimonial",
    detail: "Histórico do patrimônio ao longo do tempo",
    icon: Activity,
  },
  {
    title: "Gastos por categoria",
    detail: "Distribuição das despesas classificadas",
    icon: ChartPie,
  },
  {
    title: "Movimentações recentes",
    detail: "Últimos lançamentos das contas",
    icon: ArrowDownUp,
  },
];

export default async function OverviewPage() {
  const data = await loadAuthenticatedOverview();
  return (
    <>
      <PageHeading
        title="Visão geral"
        description="Consulte suas contas registradas e o estado das conexões."
      />
      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section
          aria-labelledby="patrimonio-titulo"
          className="rounded-panel border border-overview-border bg-overview p-5 text-overview-text sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2
              id="patrimonio-titulo"
              className="text-sm font-medium tracking-wide text-overview-muted"
            >
              Patrimônio líquido
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-overview-border px-2.5 py-1 text-xs font-medium text-overview-muted">
              <ChartColumn size={13} aria-hidden="true" /> Planejado
            </span>
          </div>
          <p className="mt-5 text-[clamp(1.9rem,4vw,3.25rem)] leading-none font-semibold tracking-[-0.055em] wrap-anywhere">
            Indisponível
          </p>
          <dl className="mt-6 grid grid-cols-2 gap-4 gap-y-3 border-t border-overview-border pt-4 sm:grid-cols-3">
            {["Saldo disponível", "Receitas", "Despesas"].map((label) => (
              <div key={label}>
                <dt className="text-xs leading-relaxed text-overview-muted sm:text-sm">
                  {label}
                </dt>
                <dd className="mt-1 text-sm font-medium">Indisponível</dd>
              </div>
            ))}
          </dl>
        </section>
        <ConnectionsOverview data={data} showLink />
      </div>
      <section aria-labelledby="analises-titulo" className="mt-8 sm:mt-10">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="analises-titulo"
            className="text-xl font-semibold tracking-tight sm:text-2xl"
          >
            Análises planejadas
          </h2>
        </div>
        <ul className="divide-y divide-border border-y border-border">
          {plannedViews.map(({ title, detail, icon: Icon }) => (
            <li key={title} className="flex items-center gap-3 py-3.5 sm:gap-4">
              <span className="grid size-9 shrink-0 place-items-center rounded-md bg-accent text-accent-foreground">
                <Icon size={17} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {detail}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
