import type { ReactNode } from "react";
import { CodeFinanceWordmark } from "@/components/brand/code-finance-mark";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col overflow-x-clip bg-background">
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-6">
        <section
          aria-labelledby="auth-title"
          className="w-full max-w-[23.5rem] motion-safe:animate-[tab-panel-in_var(--duration-base)_var(--ease-standard)_both]"
        >
          <div className="mb-7 flex justify-center">
            <CodeFinanceWordmark symbolSize={32} />
          </div>

          <div className="rounded-2xl border border-border/75 bg-surface p-6 shadow-panel sm:p-7">
            {children}
          </div>

          <p className="mt-6 text-center text-xs text-muted-foreground">
            Code Fable
          </p>
        </section>
      </main>
    </div>
  );
}
