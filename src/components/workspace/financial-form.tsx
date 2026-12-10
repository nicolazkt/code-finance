"use client";

import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { FinancialFeedback } from "@/app/app/finance-actions";

export function FinancialForm({
  action,
  children,
  label,
  primary = false,
}: {
  action: (
    state: FinancialFeedback,
    form: FormData,
  ) => Promise<FinancialFeedback>;
  children?: ReactNode;
  label: string;
  primary?: boolean;
}) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit} className="grid min-w-0 gap-3" aria-busy={pending}>
      {children}
      <Button
        type="submit"
        disabled={pending}
        className={
          primary
            ? "w-fit bg-primary px-4 text-primary-foreground hover:enabled:brightness-90"
            : "w-fit border border-border px-4 hover:bg-secondary"
        }
      >
        {pending ? "Em andamento…" : label}
      </Button>
      <p
        role="status"
        className={
          state.ok ? "text-sm text-positive" : "text-sm text-muted-foreground"
        }
      >
        {pending ? "" : state.message}
      </p>
    </form>
  );
}
