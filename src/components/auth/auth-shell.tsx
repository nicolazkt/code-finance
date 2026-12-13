import type { ReactNode } from "react";
import Link from "next/link";
import { Lock, ShieldCheck, Sparkles } from "lucide-react";
import { ThemeControls } from "@/components/theme/theme-controls";

function BrandMark() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-control bg-primary font-mono text-[0.7rem] font-semibold tracking-tight text-primary-foreground shadow-xs"
      >
        CF
      </span>
      <span className="text-base font-semibold tracking-[-0.03em]">
        Code Finance
      </span>
    </span>
  );
}

function InstitutionalCanvas() {
  return (
    <aside
      aria-label="Identidade Code Finance"
      className="wealth-hero relative hidden min-h-[34rem] flex-col justify-between overflow-hidden rounded-[1.75rem] border border-overview-border p-10 text-overview-text lg:flex"
    >
      {/* Subtle abstract geometric financial curves — purely decorative, zero real financial data */}
      <svg
        aria-hidden="true"
        viewBox="0 0 560 420"
        fill="none"
        className="pointer-events-none absolute -right-12 -bottom-10 h-80 w-[30rem] opacity-30"
      >
        <defs>
          <linearGradient id="cf-curve-a" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#60A5FA" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#0048F5" stopOpacity="0.05" />
          </linearGradient>
          <linearGradient id="cf-curve-b" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#34D399" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#60A5FA" stopOpacity="0.1" />
          </linearGradient>
        </defs>
        <path
          d="M24 340 C120 315, 165 210, 265 215 C365 220, 410 115, 536 74"
          stroke="url(#cf-curve-a)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M24 378 C145 352, 220 284, 325 268 C420 253, 465 182, 536 154"
          stroke="url(#cf-curve-b)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="265" cy="215" r="5" fill="#93C5FD" />
        <circle cx="430" cy="134" r="4" fill="#6EE7B7" />
        <rect
          x="360"
          y="256"
          width="148"
          height="96"
          rx="20"
          stroke="#93C5FD"
          strokeOpacity="0.28"
          strokeWidth="1.2"
        />
        <rect
          x="180"
          y="286"
          width="156"
          height="78"
          rx="18"
          stroke="#FFFFFF"
          strokeOpacity="0.16"
          strokeWidth="1.2"
        />
      </svg>

      <div className="relative z-10 flex items-center justify-between">
        <BrandMark />
        <span className="rounded-full border border-overview-border bg-white/10 px-3 py-1 text-[0.72rem] font-medium tracking-wide text-overview-muted">
          Instância privada
        </span>
      </div>

      <div className="relative z-10 my-auto max-w-md space-y-5 py-8">
        <p className="text-xs font-semibold tracking-[0.14em] text-sky-300 uppercase">
          Code Fable · Gestão Financeira Pessoal
        </p>
        <h2 className="text-[2.15rem] leading-[1.08] font-semibold tracking-[-0.04em] text-white">
          Clareza diária sobre contas, cartões, planejamento e patrimônio.
        </h2>
        <p className="text-sm leading-relaxed text-overview-muted">
          Integração Open Finance somente leitura, categorização autônoma e
          acompanhamento determinístico conduzido pelo Nance — sob seu controle
          exclusivo.
        </p>

        <ul className="grid gap-2.5 pt-2 text-xs text-overview-text/90">
          <li className="flex items-center gap-2.5 rounded-xl border border-overview-border/70 bg-white/5 px-3.5 py-2.5">
            <ShieldCheck
              size={16}
              className="shrink-0 text-emerald-300"
              aria-hidden="true"
            />
            <span>Autorização no servidor com isolamento por ambiente</span>
          </li>
          <li className="flex items-center gap-2.5 rounded-xl border border-overview-border/70 bg-white/5 px-3.5 py-2.5">
            <Sparkles
              size={16}
              className="shrink-0 text-sky-300"
              aria-hidden="true"
            />
            <span>
              Saúde financeira, orçamentos, metas e relatórios em um só lugar
            </span>
          </li>
          <li className="flex items-center gap-2.5 rounded-xl border border-overview-border/70 bg-white/5 px-3.5 py-2.5">
            <Lock
              size={16}
              className="shrink-0 text-sky-200"
              aria-hidden="true"
            />
            <span>Privacidade server-side e proteção contra força bruta</span>
          </li>
        </ul>
      </div>

      <div className="relative z-10 flex items-center justify-between border-t border-overview-border/70 pt-4 text-xs text-overview-muted">
        <span>Um projeto Code Fable</span>
        <span className="font-mono text-[0.7rem] opacity-80">
          Open Finance · Somente leitura
        </span>
      </div>
    </aside>
  );
}

export function AuthShell({
  children,
  privateArea = false,
}: {
  children: ReactNode;
  privateArea?: boolean;
}) {
  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-8">
        {privateArea ? (
          <BrandMark />
        ) : (
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-control focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            <BrandMark />
          </Link>
        )}
        <ThemeControls />
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center px-4 py-4 sm:px-8 sm:py-8">
        <div className="workspace-page grid w-full items-stretch gap-6 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:gap-8">
          <InstitutionalCanvas />

          <section
            aria-labelledby="auth-title"
            className="mx-auto flex w-full max-w-[27.5rem] flex-col justify-center rounded-[1.5rem] border border-border bg-surface px-5 py-7 shadow-panel sm:px-9 sm:py-10 lg:max-w-none"
          >
            <div className="mx-auto w-full max-w-[23.5rem]">{children}</div>
          </section>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-6xl px-4 py-5 text-center text-xs text-muted-foreground sm:px-8 lg:text-right">
        Um projeto Code Fable
      </footer>
    </div>
  );
}
