import type { ReactNode } from "react";
import Link from "next/link";
import { ThemeControls } from "@/components/theme/theme-controls";

export function AuthShell({
  children,
  privateArea = false,
}: {
  children: ReactNode;
  privateArea?: boolean;
}) {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-5 py-4 sm:px-8">
        {privateArea ? (
          <p className="text-lg font-semibold tracking-tight">Code Finance</p>
        ) : (
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-sm text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            Code Finance
          </Link>
        )}
        <ThemeControls />
      </header>
      <main className="grid flex-1 place-items-center px-4 py-6 sm:px-8 sm:py-10">
        <section
          aria-labelledby="auth-title"
          className="w-full max-w-[28rem] rounded-2xl border border-border bg-surface px-5 py-7 sm:px-9 sm:py-9"
        >
          {children}
        </section>
      </main>
      <footer className="mx-auto w-full max-w-7xl px-5 py-5 text-center text-xs text-muted-foreground sm:px-8">
        Um projeto Code Fable
      </footer>
    </div>
  );
}
