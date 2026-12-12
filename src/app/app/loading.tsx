import { Skeleton } from "@/components/ui/skeleton";

export default function WorkspaceLoading() {
  return (
    <div
      role="status"
      aria-label="Carregando dados financeiros"
      className="space-y-4 sm:space-y-5"
    >
      <span className="sr-only">Carregando dados financeiros…</span>
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-9 w-44 rounded-xl" />
        <Skeleton className="h-9 w-28 rounded-control" />
      </div>
      <div aria-hidden="true" className="grid gap-4 sm:gap-5 xl:grid-cols-12">
        <div className="workspace-panel grid h-52 content-center gap-4 xl:col-span-6">
          <Skeleton className="h-3.5 w-32 rounded-full" />
          <Skeleton className="h-10 w-48 max-w-full rounded-xl" />
          <Skeleton className="h-3.5 w-3/4 rounded-full" />
        </div>
        <div className="workspace-panel grid h-52 content-center gap-4 xl:col-span-6">
          <Skeleton className="h-4 w-2/3 rounded-full" />
          <Skeleton className="h-4 w-1/2 rounded-full" />
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="h-14 rounded-xl" />
            <Skeleton className="h-14 rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}
