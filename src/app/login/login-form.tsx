"use client";

import { ArrowRight, LoaderCircle } from "lucide-react";
import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { startGoogleLogin } from "./actions";

export function LoginForm({ enabled }: { enabled: boolean }) {
  const [state, action, pending] = useActionState(startGoogleLogin, {});

  return (
    <form action={action} aria-busy={pending} className="mt-8">
      <Button
        type="submit"
        disabled={!enabled || pending}
        className="min-h-12 w-full justify-between gap-3 bg-primary px-4 text-base font-semibold text-primary-foreground hover:enabled:brightness-90 disabled:opacity-65"
      >
        {pending ? "Redirecionando para o Google…" : "Continuar com Google"}
        {pending ? (
          <LoaderCircle
            size={18}
            className="motion-safe:animate-spin"
            aria-hidden="true"
          />
        ) : (
          <ArrowRight size={19} aria-hidden="true" />
        )}
      </Button>
      {state.message && (
        <p role="alert" className="mt-4 text-sm text-negative">
          {state.message}
        </p>
      )}
    </form>
  );
}
