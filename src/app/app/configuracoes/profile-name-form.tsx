"use client";

import { useActionState } from "react";
import { saveUserDisplayName } from "../experience-actions";
import { Button } from "@/components/ui/button";
import { fieldStyle } from "@/components/workspace/financial-ui";

export function ProfileNameForm({
  initialDisplayName,
}: {
  initialDisplayName: string | null;
}) {
  const [feedback, save, pending] = useActionState(saveUserDisplayName, {});

  return (
    <form action={save} className="space-y-3 py-3.5">
      <div className="space-y-1.5">
        <label
          htmlFor="profile-display-name"
          className="block text-sm font-medium text-foreground"
        >
          Nome de exibição
        </label>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            id="profile-display-name"
            name="displayName"
            type="text"
            maxLength={60}
            autoComplete="given-name"
            placeholder="Como prefere ser chamado?"
            defaultValue={initialDisplayName ?? ""}
            className={fieldStyle + " flex-1"}
          />
          <Button
            type="submit"
            variant="outline"
            size="sm"
            disabled={pending}
            className="min-h-11 shrink-0 px-4"
          >
            {pending ? "Salvando…" : "Salvar nome"}
          </Button>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Usado na saudação inicial (ex.: Bom dia, Nome!) e nas iniciais do seu
          perfil. Deixe em branco para usar saudação genérica.
        </p>
      </div>
      {feedback.message && (
        <p
          role="status"
          className={
            feedback.ok
              ? "text-xs font-medium text-positive"
              : "text-xs text-negative"
          }
        >
          {feedback.message}
        </p>
      )}
    </form>
  );
}
