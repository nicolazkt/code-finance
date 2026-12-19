"use client";

import { Ellipsis, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { NanceAvatar } from "@/components/workspace/nance";
import { useNanceAssistant } from "@/components/workspace/nance-context";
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

const mobileShortLabels: Record<string, string> = {
  "/app": "Início",
  "/app/transacoes": "Extrato",
  "/app/cartoes": "Cartões",
  "/app/investimentos": "Invest.",
};

function current(pathname: string, { href }: Destination, inMoreSheet = false) {
  if (pathname === "/app/saude") {
    return inMoreSheet ? href === "/app/saude" : href === "/app/insights";
  }
  if (pathname === "/app/nance") {
    return inMoreSheet ? href === "/app/nance" : href === "/app/insights";
  }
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
  rail = false,
  inMoreSheet = false,
  onClick,
}: {
  item: Destination;
  pathname: string;
  rail?: boolean;
  inMoreSheet?: boolean;
  onClick?: () => void;
}) {
  const { href, label, icon: Icon } = item;

  return (
    <Link
      href={href}
      prefetch={false}
      aria-current={current(pathname, item, inMoreSheet) ? "page" : undefined}
      aria-label={rail ? label : undefined}
      onClick={onClick}
      className={cn(
        navBase,
        navTone,
        rail
          ? "workspace-nav-link relative flex min-h-11 items-center gap-3 pl-[0.9375rem] pr-3 text-sm"
          : "workspace-nav-link relative flex min-h-11 items-center gap-3 px-3 text-sm",
      )}
    >
      <Icon
        size={18}
        strokeWidth={1.8}
        aria-hidden="true"
        className="shrink-0"
      />
      <span className={rail ? "workspace-rail-label" : undefined}>{label}</span>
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
  const assistant = useNanceAssistant();
  const dialog = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [optimistic, setOptimistic] = useState<{
    from: string;
    target: string;
  } | null>(null);

  const effectivePath =
    optimistic && optimistic.from === pathname ? optimistic.target : pathname;

  useEffect(() => {
    dialog.current?.close();
  }, [pathname]);

  useEffect(() => {
    const onPopState = () => setOptimistic(null);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (!optimistic) return;
    const timer = window.setTimeout(() => setOptimistic(null), 1800);
    return () => window.clearTimeout(timer);
  }, [optimistic]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    const closeOnDesktop = () => {
      if (desktop.matches) dialog.current?.close();
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  const moreActive = moreDestinations.some((item) =>
    current(effectivePath, item, true),
  );
  const primaryActiveIndex = mobileDestinations.findIndex((item) =>
    current(effectivePath, item),
  );
  const activeSlotIndex =
    open || moreActive ? 4 : primaryActiveIndex >= 0 ? primaryActiveIndex : 0;

  const showNanceTrigger =
    Boolean(assistant) && !pathname.startsWith("/app/nance");
  const nanceOpen = assistant?.open ?? false;
  const nanceSending = assistant?.sending ?? false;

  return (
    <div className="lg:hidden">
      <div className="workspace-island-wrap pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-center justify-center gap-2">
        <nav
          aria-label="Navegação móvel"
          className="workspace-island pointer-events-auto min-w-0 flex-1 max-w-[22.5rem] rounded-[1.9rem] border border-border/80 p-1.5"
        >
          <div className="relative grid grid-cols-5 items-center">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 z-0 w-1/5 rounded-[1.4rem] bg-accent shadow-2xs motion-safe:transition-transform motion-safe:duration-[var(--duration-base)] motion-safe:ease-[var(--ease-standard)]"
              style={{
                transform: `translate3d(${activeSlotIndex * 100}%, 0, 0)`,
              }}
            />
            {mobileDestinations.map((item, index) => {
              const Icon = item.icon;
              const isCurrent = current(pathname, item);
              const isVisualActive = activeSlotIndex === index;
              const shortLabel = mobileShortLabels[item.href] ?? item.label;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-label={item.label}
                  aria-current={isCurrent ? "page" : undefined}
                  onClick={() => {
                    if (item.href !== pathname) {
                      setOptimistic({ from: pathname, target: item.href });
                    }
                  }}
                  className={cn(
                    "relative z-10 flex min-h-[3.25rem] min-w-0 flex-col items-center justify-center gap-0.5 rounded-[1.4rem] px-0.5 text-center touch-manipulation",
                    "focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    "motion-safe:transition-[color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.95]",
                    isVisualActive
                      ? "font-semibold text-accent-foreground"
                      : "font-medium text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon
                    size={20}
                    strokeWidth={isVisualActive ? 2.1 : 1.8}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span className="max-w-full truncate text-[0.65625rem] leading-tight">
                    {shortLabel}
                  </span>
                </Link>
              );
            })}
            <button
              ref={triggerRef}
              type="button"
              aria-label="Mais"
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
                "relative z-10 flex min-h-[3.25rem] min-w-0 flex-col items-center justify-center gap-0.5 rounded-[1.4rem] px-0.5 text-center touch-manipulation",
                "focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                "motion-safe:transition-[color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.95]",
                activeSlotIndex === 4
                  ? "font-semibold text-accent-foreground"
                  : "font-medium text-muted-foreground hover:text-foreground",
              )}
            >
              <Ellipsis
                size={20}
                strokeWidth={activeSlotIndex === 4 ? 2.1 : 1.8}
                aria-hidden="true"
                className="shrink-0"
              />
              <span className="max-w-full truncate text-[0.65625rem] leading-tight">
                Mais
              </span>
            </button>
          </div>
        </nav>

        {showNanceTrigger && (
          <button
            type="button"
            onClick={() => assistant?.setOpen(!nanceOpen)}
            aria-expanded={nanceOpen}
            aria-label={
              nanceOpen ? "Minimizar Nance AI" : "Abrir assistente Nance AI"
            }
            className={cn(
              "workspace-island pointer-events-auto grid size-[4rem] shrink-0 place-items-center rounded-full border border-border/80 touch-manipulation",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              "motion-safe:transition-[transform,background-color] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.94]",
              nanceOpen && "bg-accent",
            )}
          >
            <NanceAvatar
              state={nanceSending ? "building" : "private"}
              interactive={nanceOpen ? "greet" : "idle"}
              size={30}
            />
          </button>
        )}
      </div>

      <dialog
        ref={dialog}
        id="workspace-more"
        aria-labelledby="workspace-more-title"
        onClose={() => {
          setOpen(false);
          triggerRef.current?.focus();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
        className="workspace-more-dialog bg-transparent text-foreground"
      >
        <section className="workspace-more-panel mx-auto w-full max-w-xl rounded-t-[1.75rem] border border-border bg-surface px-4 pt-2.5">
          <div
            aria-hidden="true"
            className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-border"
          />
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2
              id="workspace-more-title"
              className="pl-3 text-lg font-semibold tracking-tight"
            >
              Mais áreas
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Fechar mais áreas"
              onClick={() => dialog.current?.close()}
            >
              <X size={19} aria-hidden="true" />
            </Button>
          </div>
          <nav aria-label="Mais áreas do Code Finance">
            <ul className="grid gap-1">
              {moreDestinations.map((item) => (
                <li key={item.href}>
                  <DestinationLink
                    item={item}
                    pathname={pathname}
                    inMoreSheet
                    onClick={() => {
                      if (item.href !== pathname) {
                        setOptimistic({ from: pathname, target: item.href });
                      }
                      dialog.current?.close();
                    }}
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
