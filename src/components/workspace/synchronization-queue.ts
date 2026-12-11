import type { SynchronizationState } from "@/app/app/finance-actions";

export type ConnectionSyncState =
  SynchronizationState | "RUNNING" | "UNCONFIRMED";

export type ConnectionSyncResults = Partial<
  Record<string, ConnectionSyncState>
>;

export function pendingConnections(
  batch: readonly string[],
  authorized: readonly string[],
  results: ConnectionSyncResults,
) {
  return batch.filter(
    (id) => authorized.includes(id) && results[id] !== "SUCCEEDED",
  );
}

export async function runSynchronizationQueue(
  ids: readonly string[],
  synchronize: (id: string) => Promise<SynchronizationState>,
  report: (id: string, state: ConnectionSyncState) => void,
  signal: AbortSignal,
) {
  for (const id of ids) {
    if (signal.aborted) return;
    report(id, "RUNNING");
    const state = await synchronize(id).catch(() => "UNCONFIRMED" as const);
    if (signal.aborted) return;
    report(id, state);
  }
}
