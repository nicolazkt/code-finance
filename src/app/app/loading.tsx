import { Skeleton } from "@/components/ui/skeleton";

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
        <div className="workspace-panel grid h-48 content-center gap-5">
          <Skeleton className="h-3 w-28 rounded-full" />
          <Skeleton className="h-9 w-44 max-w-full rounded-xl" />
        </div>
        <div className="workspace-panel grid h-48 content-center gap-4">
          <Skeleton className="h-4 w-2/3 rounded-full" />
          <Skeleton className="h-4 w-1/2 rounded-full" />
          <Skeleton className="h-4 w-3/4 rounded-full" />
        </div>
      </div>
    </div>
  );
}
