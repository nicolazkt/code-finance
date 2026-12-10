import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { OwnerOverview } from "@/server/data/owner-overview.mts";
import { StatusLabel } from "./page-parts";

const stateLabels = {
  AVAILABLE: { text: "Disponível", tone: "positive" },
  STALE: { text: "Desatualizada", tone: "muted" },
  UNKNOWN: { text: "Sem estado confirmado", tone: "muted" },
  UNAVAILABLE: { text: "Indisponível", tone: "negative" },
  ERROR: { text: "Com falha", tone: "negative" },
  EXPIRED: { text: "Autorização expirada", tone: "negative" },
} as const;

const syncDate = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export function ConnectionsOverview({
  data,
  showLink = false,
}: {
  data: OwnerOverview | null;
  showLink?: boolean;
}) {
  return (
    <section
      aria-labelledby="conexoes-titulo"
      className="rounded-panel border border-border bg-surface p-5 sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id="conexoes-titulo"
          className="text-lg font-semibold tracking-tight"
        >
          Conexões e sincronização
        </h2>
        {showLink && (
          <Link
            href="/app/contas"
            aria-label="Ver contas"
            className="grid size-11 shrink-0 place-items-center rounded-md border border-border text-accent-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        )}
      </div>
      {data ? (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-3 border-b border-border pb-4">
            <div>
              <dt className="text-sm text-muted-foreground">
                Contas bancárias
              </dt>
              <dd className="mt-1 font-mono text-3xl leading-none font-semibold tracking-tight tabular-nums">
                {data.bankAccounts}
              </dd>
            </div>
            <div className="border-s border-border ps-4">
              <dt className="text-sm text-muted-foreground">
                Conexões registradas
              </dt>
              <dd className="mt-1 font-mono text-3xl leading-none font-semibold tracking-tight tabular-nums">
                {data.connections}
              </dd>
            </div>
          </dl>
          {data.connections > 0 ? (
            <>
              <ul
                aria-label="Estados das conexões"
                className="mt-4 flex flex-wrap gap-x-4 gap-y-2"
              >
                {data.states.map(({ availability, count }) => {
                  const { text, tone } = stateLabels[availability];
                  return (
                    <li key={availability}>
                      <StatusLabel tone={tone}>
                        {text} <span className="font-mono">{count}</span>
                      </StatusLabel>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                {data.lastSuccessfulSync ? (
                  <>
                    Última sincronização concluída em{" "}
                    <time dateTime={data.lastSuccessfulSync.toISOString()}>
                      {syncDate.format(data.lastSuccessfulSync)}
                    </time>
                    .
                  </>
                ) : (
                  "Ainda não há uma sincronização concluída."
                )}
              </p>
            </>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">
              Nenhuma conexão registrada.
            </p>
          )}
        </>
      ) : (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          A consulta de contas e conexões está indisponível. Tente atualizar a
          página.
        </p>
      )}
    </section>
  );
}
