import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  NANCE_IDENTITY,
  NanceAvatar,
  type NanceState,
} from "@/components/workspace/nance";

export type IntelligenceTabKey = "insights" | "saude" | "nance";

export const intelligenceTabs: readonly {
  key: IntelligenceTabKey;
  label: string;
  href: string;
}[] = [
  { key: "insights", label: "Insights", href: "/app/insights" },
  { key: "saude", label: "Saúde financeira", href: "/app/saude" },
  { key: "nance", label: "Nance AI", href: "/app/nance" },
];

export function IntelligenceNav({
  active,
  nanceState = "learning",
}: {
  active: IntelligenceTabKey;
  nanceState?: NanceState;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-border bg-surface px-4 py-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <NanceAvatar state={nanceState} size={34} />
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-tight text-foreground">
            {NANCE_IDENTITY.role}
          </p>
          <p className="truncate text-[0.72rem] text-muted-foreground">
            {NANCE_IDENTITY.name} · {NANCE_IDENTITY.tagline}
          </p>
        </div>
      </div>
      <div className="max-w-full overflow-x-auto">
        <SegmentedControl
          ariaLabel="Navegação de Inteligência financeira"
          ariaCurrent="page"
          size="sm"
          activeKey={active}
          items={intelligenceTabs.map((tab) => ({
            key: tab.key,
            label: tab.label,
            href: tab.href,
            scroll: false,
          }))}
        />
      </div>
    </div>
  );
}
