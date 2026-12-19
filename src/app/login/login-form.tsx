"use client";

import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  maxPasswordLength,
  minPasswordLength,
} from "@/validation/credentials.mts";
import { signInWithPassword, startGoogleLogin } from "./actions";

const field =
  "min-h-11 w-full rounded-xl border border-border bg-background px-3.5 text-base text-foreground placeholder:text-muted-foreground/65 focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-colors motion-safe:duration-[var(--duration-instant)] disabled:opacity-65 sm:text-sm";
const press =
  "motion-safe:transition-[transform,background-color,filter] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:enabled:scale-[0.98]";

export function LoginForm({
  enabled,
  googleEnabled,
}: {
  enabled: boolean;
  googleEnabled: boolean;
}) {
  const [state, action, pending] = useActionState(signInWithPassword, {});
  const [googleState, googleAction, googlePending] = useActionState(
    startGoogleLogin,
    {},
  );
  const [email, setEmail] = useState("");
  const [visible, setVisible] = useState(false);
  const busy = pending || googlePending;

  return (
    <>
      <form
        action={action}
        aria-busy={pending}
        className="mt-6 space-y-4 sm:mt-7"
      >
        <div className="space-y-1.5">
          <label htmlFor="login-email" className="block text-sm font-medium">
            E-mail
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={320}
            disabled={!enabled}
            className={field}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="login-password" className="block text-sm font-medium">
            Senha
          </label>
          <div className="relative">
            <input
              id="login-password"
              name="password"
              type={visible ? "text" : "password"}
              autoComplete="current-password"
              autoCapitalize="none"
              spellCheck={false}
              required
              pattern={`[\\s\\S]{${minPasswordLength},}`}
              maxLength={maxPasswordLength}
              aria-describedby="login-password-hint"
              disabled={!enabled}
              className={field + " pe-14"}
            />
            <Button
              aria-controls="login-password"
              aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
              type="button"
              disabled={!enabled}
              onClick={() => setVisible((shown) => !shown)}
              className="absolute inset-e-1 top-0.5 px-0 text-muted-foreground hover:text-foreground"
            >
              {visible ? (
                <EyeOff size={19} aria-hidden="true" />
              ) : (
                <Eye size={19} aria-hidden="true" />
              )}
            </Button>
          </div>
          <p id="login-password-hint" className="text-sm text-muted-foreground">
            Use pelo menos {minPasswordLength} caracteres.
          </p>
        </div>
        {state.message && (
          <p
            role="alert"
            className="rounded-control border border-negative/25 bg-negative/8 px-3.5 py-2.5 text-sm leading-relaxed text-negative"
          >
            {state.message}
          </p>
        )}
        <Button
          type="submit"
          disabled={!enabled || busy}
          className={
            press +
            " min-h-11 w-full gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-xs hover:enabled:brightness-105 disabled:bg-secondary disabled:text-muted-foreground"
          }
        >
          {pending && (
            <LoaderCircle
              size={16}
              aria-hidden="true"
              className="motion-safe:animate-spin"
            />
          )}
          {pending ? "Entrando…" : "Entrar"}
        </Button>
      </form>
      <div
        className="my-5 flex items-center gap-3 text-xs text-muted-foreground"
        aria-hidden="true"
      >
        <span className="h-px flex-1 bg-border/80" />
        ou
        <span className="h-px flex-1 bg-border/80" />
      </div>
      <form action={googleAction} aria-busy={googlePending}>
        <Button
          type="submit"
          disabled={!googleEnabled || busy}
          aria-describedby={!googleEnabled ? "google-status" : undefined}
          className={
            press +
            " min-h-11 w-full rounded-xl border border-border/80 bg-background text-sm font-medium text-foreground hover:enabled:bg-secondary disabled:text-muted-foreground"
          }
        >
          {googlePending ? "Redirecionando…" : "Continuar com Google"}
        </Button>
        {!googleEnabled && (
          <p
            id="google-status"
            className="mt-2.5 text-center text-xs text-muted-foreground"
          >
            Disponível futuramente
          </p>
        )}
        {googleState.message && (
          <p role="alert" className="mt-3 text-sm text-negative">
            {googleState.message}
          </p>
        )}
      </form>
    </>
  );
}
