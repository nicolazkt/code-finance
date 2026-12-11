"use client";

import { useId, useRef, type ReactNode } from "react";
import { Ellipsis, X } from "lucide-react";
import styles from "./transaction-preview.module.css";

export function TransactionPreview({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = useId();
  return (
    <>
      <button
        type="button"
        ref={trigger}
        aria-label={`Opções de ${label}`}
        aria-haspopup="dialog"
        className="grid min-h-11 min-w-11 place-items-center self-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring"
        onClick={() => dialog.current?.showModal()}
      >
        <Ellipsis size={20} aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={title}
        onClose={() => trigger.current?.focus()}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
        className={`fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] max-w-none overflow-y-auto rounded-t-panel border border-border bg-surface p-0 text-foreground shadow-overlay backdrop:bg-foreground/25 backdrop:backdrop-blur-xs sm:inset-y-3 sm:inset-s-auto sm:inset-e-3 sm:max-h-none sm:w-[27rem] sm:rounded-panel ${styles.preview}`}
      >
        <div className="p-5 sm:p-6">
          <div className="mb-3 flex items-start justify-between gap-3">
            <h2
              id={title}
              className="min-w-0 py-2 text-lg font-semibold tracking-tight wrap-anywhere"
            >
              {label}
            </h2>
            <button
              type="button"
              aria-label="Fechar detalhes"
              className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() => dialog.current?.close()}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  );
}
