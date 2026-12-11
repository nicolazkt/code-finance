"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { reclassifyHistory } from "./categorization-actions";

const firstPage = {
  next: undefined as string | undefined,
  scanned: 0,
  categoriesChanged: 0,
  classificationsChanged: 0,
};

export function ReclassifyHistory() {
  const [progress, setProgress] = useState(firstPage);
  const [status, setStatus] = useState<"idle" | "running" | "failed" | "done">(
    "idle",
  );
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function run() {
    let current = status === "failed" ? progress : firstPage;
    setProgress(current);
    setStatus("running");
    startTransition(async () => {
      do {
        const result = await reclassifyHistory(current.next).catch(() => null);
        if (!result) {
          setStatus("failed");
          router.refresh();
          return;
        }
        current = {
          next: result.next ?? undefined,
          scanned: current.scanned + result.scanned,
          categoriesChanged:
            current.categoriesChanged + result.categoriesChanged,
          classificationsChanged:
            current.classificationsChanged + result.classificationsChanged,
        };
        setProgress(current);
      } while (current.next);
      setStatus("done");
    });
  }

  const message = {
    idle: "",
    running: "Reclassificando histórico…",
    failed:
      "A reclassificação foi interrompida. Você pode continuar de onde parou.",
    done: "Histórico reclassificado.",
  }[status];

  return (
    <div className="grid gap-2 border-t border-border pt-4">
      <p className="max-w-prose text-sm text-muted-foreground">
        Reaplique as regras ativas a todos os lançamentos importados. Escolhas
        manuais e vínculos confirmados são preservados.
      </p>
      <Button
        className="w-fit border border-border px-4 hover:bg-secondary disabled:opacity-60"
        disabled={pending}
        onClick={run}
      >
        {pending
          ? "Reclassificando…"
          : status === "failed"
            ? "Continuar reclassificação"
            : "Reclassificar histórico"}
      </Button>
      <p
        role="status"
        className={
          status === "done"
            ? "text-sm text-positive"
            : "text-sm text-muted-foreground"
        }
      >
        {message}
        {status !== "idle" &&
          ` ${progress.scanned} processadas · ${progress.categoriesChanged} alterações de categoria · ${progress.classificationsChanged} alterações de classificação`}
      </p>
    </div>
  );
}
