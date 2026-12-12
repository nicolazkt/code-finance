"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { useActionState, useRef } from "react";
import { saveBalanceInvestmentTreatment } from "@/app/app/contas/[id]/wealth-actions";
import { Button } from "@/components/ui/button";
import { fieldStyle } from "@/components/workspace/financial-ui";
import { money } from "@/domain/finance/presentation.mts";

export type AmbiguousConnectionDetail = {
  connectionId: string;
  institutionName: string;
  bankAccounts: {
    id: string;
    name: string;
    balance: string | null;
    currency: string | null;
    treatment: "INCLUDES" | "EXCLUDES" | null;
  }[];
  investmentTotal: string | null;
  investmentCount: number;
};

function AccountTreatmentRow({
  account,
  hidden,
}: {
  account: AmbiguousConnectionDetail["bankAccounts"][number];
  hidden: boolean;
}) {
  const [feedback, save, pending] = useActionState(
    saveBalanceInvestmentTreatment.bind(null, account.id),
    { message: "" },
  );

  return (
    <form action={save} className="space-y-2.5 rounded-xl bg-background p-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">{account.name}</span>
        <span className="text-sm font-medium tabular-nums text-muted-foreground">
          {hidden ? (
            <span role="img" aria-label="Valor oculto" data-mask>
              ••••
            </span>
          ) : account.balance !== null ? (
            money(account.balance, account.currency)
          ) : (
            "Indisponível"
          )}
        </span>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="grid flex-1 gap-1 text-xs font-medium text-muted-foreground">
          Relação com investimentos desta conexão
          <select
            name="treatment"
            defaultValue={account.treatment ?? ""}
            className={fieldStyle}
          >
            <option value="">
              Desconhecida ou inclusão parcial (estimativa consolidada permanece
              indisponível)
            </option>
            <option value="EXCLUDES">
              Saldo não inclui investimentos (somar ambos)
            </option>
            <option value="INCLUDES">
              Saldo já inclui todas as posições (evitar soma dupla)
            </option>
          </select>
        </label>
        <Button
          type="submit"
          variant="primary"
          disabled={pending}
          className="shrink-0"
        >
          {pending ? "Salvando…" : "Confirmar"}
        </Button>
      </div>
      {feedback.message && (
        <p
          role="status"
          className={
            feedback.ok
              ? "text-xs font-medium text-positive"
              : "text-xs font-medium text-negative"
          }
        >
          {feedback.message}
        </p>
      )}
    </form>
  );
}

export function WealthEstimationDialog({
  connections,
  hidden,
  variant = "hero",
}: {
  connections: readonly AmbiguousConnectionDetail[];
  hidden: boolean;
  variant?: "hero" | "surface";
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  if (connections.length === 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className={
          variant === "hero"
            ? "inline-flex min-h-10 items-center gap-2 rounded-control border border-overview-border bg-white/10 px-3.5 text-sm font-medium text-overview-text touch-manipulation hover:bg-white/16 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-overview-text motion-safe:transition-[background-color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.98]"
            : "inline-flex min-h-10 items-center gap-2 rounded-control border border-border bg-background px-3.5 text-sm font-medium text-foreground touch-manipulation hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-[background-color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.98]"
        }
      >
        <SlidersHorizontal size={15} aria-hidden="true" />
        Configurar estimativa
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="configurar-estimativa-titulo"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialogRef.current?.close();
        }}
        className="workspace-modal m-auto max-h-[min(90dvh,46rem)] w-[min(36rem,calc(100vw-1.5rem))] overflow-hidden rounded-panel border border-border bg-surface p-0 text-foreground shadow-[var(--shadow-overlay)] backdrop:bg-[var(--overlay-backdrop)]"
      >
        <div className="flex max-h-[min(90dvh,46rem)] flex-col">
          <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
            <div>
              <h2
                id="configurar-estimativa-titulo"
                className="text-lg font-semibold tracking-tight"
              >
                Configurar estimativa patrimonial
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                Algumas instituições somam aplicações automáticas no saldo da
                conta. Confirme a relação em cada conexão para evitar dupla
                contagem e liberar também a liquidez na Saúde financeira.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Fechar configuração da estimativa"
              onClick={() => dialogRef.current?.close()}
            >
              <X size={18} aria-hidden="true" />
            </Button>
          </header>

          <div className="space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
            {connections.map((conn) => (
              <section
                key={conn.connectionId}
                className="space-y-3 rounded-panel border border-border p-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold">
                    {conn.institutionName}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Investimentos observados ({conn.investmentCount}):{" "}
                    <strong className="font-semibold text-foreground tabular-nums">
                      {hidden ? (
                        <span role="img" aria-label="Valor oculto" data-mask>
                          ••••
                        </span>
                      ) : conn.investmentTotal !== null ? (
                        money(conn.investmentTotal, "BRL")
                      ) : (
                        "Indisponível"
                      )}
                    </strong>
                  </p>
                </div>
                <div className="space-y-2.5">
                  {conn.bankAccounts.map((account) => (
                    <AccountTreatmentRow
                      key={account.id}
                      account={account}
                      hidden={hidden}
                    />
                  ))}
                </div>
              </section>
            ))}
            <p className="text-xs leading-relaxed text-muted-foreground">
              Se apenas parte dos investimentos estiver somada ao saldo,
              selecione a opção de inclusão parcial: os subtotais de contas e
              investimentos continuam visíveis separadamente, e a estimativa
              consolidada permanecerá indisponível para evitar dupla contagem.
            </p>
          </div>

          <footer className="flex justify-end border-t border-border px-5 py-3 sm:px-6">
            <Button
              type="button"
              variant="outline"
              onClick={() => dialogRef.current?.close()}
            >
              Concluir
            </Button>
          </footer>
        </div>
      </dialog>
    </>
  );
}
