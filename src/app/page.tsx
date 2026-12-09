import Link from "next/link";
import { Layers, Palette, ShieldCheck } from "lucide-react";

import { ThemeControls } from "@/components/theme/theme-controls";

const foundation = [
  {
    title: "Arquitetura modular",
    description:
      "Uma base única para a interface, as regras financeiras e o acesso a dados.",
    Icon: Layers,
  },
  {
    title: "Sistema visual",
    description:
      "Uma interface responsiva com temas claro, escuro e do sistema.",
    Icon: Palette,
  },
  {
    title: "Privacidade desde a base",
    description:
      "O projeto é open source. A futura instância pessoal terá acesso restrito.",
    Icon: ShieldCheck,
  },
];

export default function Home() {
  return (
    <div className="flex min-h-svh flex-col border-t-4 border-primary">
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-5 py-5 sm:px-10 lg:px-16">
        <p className="text-lg font-semibold tracking-tight">Code Fable</p>
        <ThemeControls />
      </header>

      <main className="mx-auto grid w-full max-w-7xl flex-1 items-center gap-12 px-5 pt-12 pb-16 sm:px-10 sm:pt-20 sm:pb-24 lg:grid-cols-[1.35fr_1fr] lg:gap-20 lg:px-16">
        <section aria-labelledby="titulo">
          <p className="inline-flex items-center gap-2 rounded-md bg-accent px-3 py-2 font-mono text-xs font-medium text-accent-foreground">
            <span
              className="size-1.5 shrink-0 rounded-full bg-current"
              aria-hidden="true"
            />
            Ambiente de desenvolvimento
          </p>
          <h1
            id="titulo"
            className="mt-6 text-[clamp(3.6rem,11vw,8rem)] leading-[0.92] font-semibold tracking-[-0.045em]"
          >
            Code{" "}
            <span className="block">
              Finance
              <span className="text-accent-foreground" aria-hidden="true">
                .
              </span>
            </span>
          </h1>
          <p className="mt-7 max-w-md text-lg leading-relaxed text-muted-foreground sm:text-xl">
            Um projeto open source de gestão financeira pessoal, pensado para
            reunir contas, transações e investimentos em um só lugar.
          </p>
          <Link
            href="/login"
            className="mt-6 inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:brightness-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Entrar
          </Link>
        </section>

        <section
          aria-labelledby="fundacao"
          className="border-t-2 border-primary pt-5"
        >
          <h2
            id="fundacao"
            className="font-mono text-xs font-medium tracking-widest text-accent-foreground uppercase"
          >
            Fase 01 · Fundação
          </h2>
          <ul className="mt-3 divide-y divide-border">
            {foundation.map(({ title, description, Icon }) => (
              <li key={title} className="flex items-start gap-4 py-5">
                <span className="grid size-10 shrink-0 place-items-center rounded-md bg-accent text-accent-foreground">
                  <Icon aria-hidden="true" size={19} />
                </span>
                <div>
                  <p className="font-semibold tracking-tight">{title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    {description}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-5 text-sm text-muted-foreground sm:px-10 lg:px-16">
          <p>Code Finance · Um projeto Code Fable</p>
          <p className="font-mono text-xs">Licença MIT</p>
        </div>
      </footer>
    </div>
  );
}
