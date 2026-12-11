"use client";

import { Ellipsis, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  type Destination,
  destinationGroups,
  mobileDestinations,
  moreDestinations,
} from "./destinations";

const navBase =
  "min-w-0 rounded-control border border-transparent touch-manipulation focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-colors motion-safe:duration-[var(--duration-instant)] active:bg-secondary";
const navTone =
  "text-muted-foreground hover:bg-secondary hover:text-foreground aria-[current=page]:border-border/80 aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-accent-foreground";

function current(pathname: string, { href }: Destination) {
  if (pathname === "/app/saude") return href === "/app/insights";
  const matched = destinationGroups
    .flatMap(({ items }) => items)
    .filter(
      (item) =>
        pathname === item.href ||
        (item.href !== "/app" && pathname.startsWith(item.href + "/")),
    )
    .sort((left, right) => right.href.length - left.href.length)[0];
  return matched?.href === href;
}

function DestinationLink({
  item,
  pathname,
  compact = false,
  rail = false,
  onClick,
}: {
  item: Destination;
  pathname: string;
  compact?: boolean;
  rail?: boolean;
  onClick?: () => void;
}) {
  const { href, label, icon: Icon } = item;

  return (
    <Link
      href={href}
      prefetch={false}
      aria-current={current(pathname, item) ? "page" : undefined}
      aria-label={rail ? label : undefined}
      onClick={onClick}
      className={cn(
        navBase,
        navTone,
        compact
          ? "flex min-h-13 flex-col items-center justify-center gap-0.5 px-0.5 text-[0.625rem] leading-tight sm:text-xs"
          : rail
            ? "workspace-nav-link relative flex min-h-11 items-center gap-3 pl-[0.9375rem] pr-3 text-sm"
            : "workspace-nav-link relative flex min-h-11 items-center gap-3 px-3 text-sm",
      )}
    >
      <Icon
        size={compact ? 20 : 18}
        strokeWidth={1.8}
        aria-hidden="true"
        className="shrink-0"
      />
      <span
        className={
          compact
            ? "text-center wrap-anywhere"
            : rail
              ? "workspace-rail-label"
              : undefined
        }
      >
        {label}
      </span>
      {rail && (
        <span aria-hidden="true" className="workspace-rail-tooltip">
          {label}
        </span>
      )}
    </Link>
  );
}

export function DesktopNavigation() {
  const pathname = usePathname();

  return (
    <nav aria-label="Navegação principal" className="space-y-3">
      {destinationGroups.map(({ label, items }) => (
        <div key={label} className="workspace-nav-group">
          <p className="workspace-rail-group-label px-3.5 text-xs font-medium text-muted-foreground">
            {label}
          </p>
          <ul aria-label={label} className="grid gap-0.5">
            {items.map((item) => (
              <li key={item.href}>
                <DestinationLink item={item} pathname={pathname} rail />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function MobileNavigation() {
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const moreActive = moreDestinations.some((item) => current(pathname, item));

  useEffect(() => {
    dialog.current?.close();
  }, [pathname]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    const closeOnDesktop = () => {
      if (desktop.matches) dialog.current?.close();
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  return (
    <div className="lg:hidden">
      <nav
        aria-label="Navegação móvel"
        className="workspace-tab-bar fixed inset-x-0 bottom-0 z-30 border-t border-border pt-1.5"
      >
        <div className="mx-auto grid max-w-xl grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.2fr)_minmax(0,0.8fr)] gap-0.5">
          {mobileDestinations.map((item) => (
            <DestinationLink
              key={item.href}
              item={item}
              pathname={pathname}
              compact
            />
          ))}
          <button
            type="button"
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-controls="workspace-more"
            onClick={() => {
              if (!dialog.current?.open) {
                dialog.current?.showModal();
                setOpen(true);
              }
            }}
            className={cn(
              navBase,
              navTone,
              "flex min-h-13 flex-col items-center justify-center gap-0.5 px-0.5 text-[0.625rem] leading-tight sm:text-xs",
              (moreActive || open) &&
                "border-border bg-accent font-semibold text-accent-foreground",
            )}
          >
            <Ellipsis size={20} aria-hidden="true" />
            Mais
          </button>
        </div>
      </nav>
      <dialog
        ref={dialog}
        id="workspace-more"
        aria-labelledby="workspace-more-title"
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
        className="workspace-more-dialog bg-transparent text-foreground"
      >
        <section className="workspace-more-panel mx-auto w-full max-w-xl rounded-t-xl border border-border bg-surface px-4 pt-3">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2
              id="workspace-more-title"
              className="pl-3 text-xl font-semibold tracking-tight"
            >
              Mais áreas
            </h2>
            <Button
              type="button"
              className="text-muted-foreground hover:bg-secondary hover:text-foreground"
              aria-label="Fechar mais áreas"
              onClick={() => dialog.current?.close()}
            >
              <X size={19} aria-hidden="true" />
            </Button>
          </div>
          <nav aria-label="Mais áreas do Code Finance">
            <ul className="grid gap-0.5">
              {moreDestinations.map((item) => (
                <li key={item.href}>
                  <DestinationLink
                    item={item}
                    pathname={pathname}
                    onClick={() => dialog.current?.close()}
                  />
                </li>
              ))}
            </ul>
          </nav>
        </section>
      </dialog>
    </div>
  );
}
