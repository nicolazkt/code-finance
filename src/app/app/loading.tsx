export default function WorkspaceLoading() {
  return (
    <div role="status" className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Carregando dados financeiros…
      </p>
      <div
        aria-hidden="true"
        className="grid gap-5 xl:grid-cols-[1.14fr_0.86fr]"
      >
        <div className="h-44 rounded-panel border border-overview-border bg-overview" />
        <div className="h-44 rounded-panel border border-border bg-surface" />
      </div>
    </div>
  );
}
