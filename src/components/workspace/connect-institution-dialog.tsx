"use client";

import { useId, useRef } from "react";
import { ExternalLink, Plus, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ConnectInstitutionDialog({
  connectedCount,
  authorizedCount,
  isPersonalMode,
}: {
  connectedCount: number;
  authorizedCount: number;
  isPersonalMode: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant="primary"
        onClick={() => dialogRef.current?.showModal()}
        className="gap-2 px-4"
      >
        <Plus size={17} aria-hidden="true" />
        Conectar instituição
      </Button>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={() => triggerRef.current?.focus()}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialogRef.current?.close();
        }}
        className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[88dvh] max-w-none overflow-y-auto rounded-t-panel border border-border bg-surface p-0 text-foreground shadow-overlay backdrop:bg-foreground/30 backdrop:backdrop-blur-xs sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-[32rem] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-panel"
      >
        <div className="space-y-4 p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id={titleId} className="text-lg font-semibold tracking-tight">
                Conectar nova instituição
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Conecte contas e cartões via Open Finance usando o portal
                oficial Meu Pluggy.
              </p>
            </div>
            <button
              type="button"
              aria-label="Fechar janela de conexão"
              onClick={() => dialogRef.current?.close()}
              className="grid size-10 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="rounded-xl border border-border bg-background p-3.5 text-xs leading-relaxed text-muted-foreground">
            <p className="flex items-center gap-1.5 font-semibold text-foreground">
              <ShieldCheck
                size={15}
                className="text-positive"
                aria-hidden="true"
              />
              Acesso somente leitura e autorizado no servidor
            </p>
            <p className="mt-1">
              {isPersonalMode
                ? `Sua instância possui ${connectedCount} ${connectedCount === 1 ? "conexão registrada" : "conexões registradas"} e ${authorizedCount} ${authorizedCount === 1 ? "item autorizado" : "itens autorizados"} na lista de acesso do servidor.`
                : `Ambiente de desenvolvimento com ${connectedCount} ${connectedCount === 1 ? "conexão sintética" : "conexões sintéticas"}. Conexões bancárias reais ficam isoladas na instância pessoal.`}
            </p>
          </div>

          <ol className="space-y-2.5 text-sm leading-relaxed text-muted-foreground">
            <li className="flex gap-2.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
                1
              </span>
              <span>
                Abra o portal oficial{" "}
                <strong className="font-semibold text-foreground">
                  Meu Pluggy
                </strong>{" "}
                e autorize o compartilhamento Open Finance da nova instituição.
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
                2
              </span>
              <span>
                Copie o{" "}
                <strong className="font-semibold text-foreground">
                  Item ID
                </strong>{" "}
                gerado e inclua-o em{" "}
                <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">
                  PLUGGY_ITEM_IDS
                </code>{" "}
                na configuração privada do servidor (mantendo a lista explícita
                de conexões autorizadas sem expor credenciais no navegador).
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
                3
              </span>
              <span>
                Execute a sincronização inicial e clique em{" "}
                <strong className="font-semibold text-foreground">
                  Atualizar agora
                </strong>{" "}
                nesta página para acompanhar saldos, faturas e movimentações.
              </span>
            </li>
          </ol>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => dialogRef.current?.close()}
            >
              Fechar
            </Button>
            <a
              href="https://meu.pluggy.ai"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-control bg-primary px-4 text-sm font-medium text-primary-foreground touch-manipulation hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-[filter,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.98]"
            >
              Abrir Meu Pluggy
              <ExternalLink size={15} aria-hidden="true" />
            </a>
          </div>
        </div>
      </dialog>
    </>
  );
}
