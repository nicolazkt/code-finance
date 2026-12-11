"use client";

import {
  createContext,
  startTransition,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { synchronizeFromWorkspace } from "@/app/app/finance-actions";
import { Button } from "@/components/ui/button";
import {
  pendingConnections,
  runSynchronizationQueue,
  type ConnectionSyncResults,
  type ConnectionSyncState,
} from "./synchronization-queue";

const messages: Record<Exclude<ConnectionSyncState, "RUNNING">, string> = {
  DISABLED: "Sincronização indisponível para esta conexão ou ambiente.",
  SUCCEEDED: "Sincronização concluída.",
  PARTIAL: "Sincronização parcial. O progresso salvo pode ser retomado.",
  FAILED: "A sincronização falhou. Você pode tentar novamente.",
  CONSENT_EXPIRED:
    "Consentimento expirado. Confira a autorização da conexão no provedor.",
  AUTH_FAILED:
    "Falha de autenticação com a fonte. Confira a conexão autorizada.",
  IN_PROGRESS: "Outra sincronização já está em andamento para esta conexão.",
  UNCONFIRMED: "Resultado indisponível. Você pode tentar novamente.",
};

const buttonMotion =
  "w-fit px-4 aria-disabled:opacity-60 motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-press motion-safe:active:scale-[0.98]";

const SyncContext = createContext<{
  results: ConnectionSyncResults;
  busy: boolean;
  batchActive: boolean;
  synchronize: (id: string) => void;
} | null>(null);

export function SynchronizationControls({
  authorized,
  children,
}: {
  authorized: readonly string[];
  children: ReactNode;
}) {
  const [results, setResults] = useState<ConnectionSyncResults>({});
  const [batch, setBatch] = useState<readonly string[]>([]);
  const [operation, setOperation] = useState<{
    kind: "batch" | "single";
    finished: number;
    total: number;
  } | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  const remaining = pendingConnections(batch, authorized, results);
  const successful = batch.filter((id) => results[id] === "SUCCEEDED").length;

  function run(
    ids: readonly string[],
    kind: "batch" | "single",
    freshBatch = false,
  ) {
    if (active.current || !ids.length) return;
    if (freshBatch) setBatch(ids);
    setResults((previous) => ({
      ...(freshBatch ? {} : previous),
      [ids[0]]: "RUNNING",
    }));
    const controller = new AbortController();
    active.current = controller;
    setOperation({ kind, finished: 0, total: ids.length });
    startTransition(async () => {
      await runSynchronizationQueue(
        ids,
        synchronizeFromWorkspace,
        (id, state) => {
          setResults((previous) => ({ ...previous, [id]: state }));
          if (state !== "RUNNING") {
            setOperation(
              (previous) =>
                previous && { ...previous, finished: previous.finished + 1 },
            );
          }
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      active.current = null;
      setOperation(null);
    });
  }

  const batchActive = operation?.kind === "batch";
  const busy = operation !== null;
  return (
    <SyncContext.Provider
      value={{
        results,
        busy,
        batchActive,
        synchronize: (id) => run([id], "single"),
      }}
    >
      {authorized.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button
            aria-disabled={busy}
            className={`${buttonMotion} bg-primary text-primary-foreground hover:brightness-90`}
            onClick={() => {
              if (remaining.length) run(remaining, "batch");
              else run(authorized, "batch", true);
            }}
          >
            {batchActive
              ? "Sincronizando conexões…"
              : remaining.length > 0
                ? "Retomar pendentes"
                : "Sincronizar todas"}
          </Button>
          <p role="status" className="w-full text-sm text-muted-foreground">
            {batchActive
              ? `${operation.finished} de ${operation.total} tentativas finalizadas. Mantenha esta página aberta até o fim.`
              : batch.length > 0 &&
                `${successful} de ${batch.length} conexões concluídas.`}
          </p>
        </div>
      )}
      <div className="grid gap-5">{children}</div>
    </SyncContext.Provider>
  );
}

export function SynchronizeConnectionButton({
  id,
  canResume,
}: {
  id: string;
  canResume: boolean;
}) {
  const context = useContext(SyncContext);
  if (!context) return null;
  const state = context.results[id];
  return (
    <div className="grid content-start gap-3">
      <Button
        aria-disabled={context.busy}
        className={`${buttonMotion} border border-border hover:bg-secondary`}
        onClick={() => context.synchronize(id)}
      >
        {state === "RUNNING"
          ? "Sincronizando conexão…"
          : canResume || state === "PARTIAL"
            ? "Retomar conexão"
            : "Sincronizar conexão"}
      </Button>
      <p
        role={context.batchActive ? undefined : "status"}
        className={
          state === "SUCCEEDED"
            ? "text-sm text-positive"
            : "text-sm text-muted-foreground"
        }
      >
        {state && state !== "RUNNING" ? messages[state] : null}
      </p>
    </div>
  );
}
