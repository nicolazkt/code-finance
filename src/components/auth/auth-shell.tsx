import type { ReactNode } from "react";
import Link from "next/link";
import { CodeFinanceSymbol } from "@/components/brand/code-finance-mark";
import { ThemeControls } from "@/components/theme/theme-controls";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-svh flex-col overflow-x-clip bg-background">
      {/* Subtle ambient light inspired by Linear / Vercel — clean in Light, Dark and AMOLED */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-80 opacity-90"
        style={{
          background:
            "radial-gradient(ellipse 68% 58% at 50% -18%, color-mix(in srgb, var(--code-blue) 12%, transparent), transparent 72%)",
        }}
      />

      <header className="relative z-10 mx-auto flex w-full max-w-5xl items-start justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-6">
        <Link
          href="/"
          aria-label="Início do Code Finance"
          className="inline-flex min-h-9 items-center gap-2 rounded-full px-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <CodeFinanceSymbol size={20} />
          <span className="hidden text-xs font-medium tracking-tight text-foreground sm:inline">
            Code Finance
          </span>
        </Link>
        <ThemeControls />
      </header>

      <main className="relative z-10 flex flex-1 flex-col items-center justify-start px-4 pt-10 pb-10 sm:justify-center sm:px-6 sm:pt-8">
        <section
          aria-labelledby="auth-title"
          className="w-full max-w-[23.5rem] motion-safe:animate-[tab-panel-in_var(--duration-base)_var(--ease-standard)_both]"
        >
          <div className="mb-7 flex flex-col items-center text-center">
            <div className="mb-4 grid size-14 place-items-center rounded-2xl border border-border/70 bg-surface shadow-xs">
              <CodeFinanceSymbol size={34} />
            </div>
          </div>

          <div className="rounded-2xl border border-border/75 bg-surface/95 p-6 shadow-panel sm:p-7">
            {children}
          </div>

          <p className="mt-6 text-center text-xs text-muted-foreground">
            Code Fable · Acesso pessoal protegido
          </p>
        </section>
      </main>
    </div>
  );
}
