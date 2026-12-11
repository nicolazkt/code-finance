import type { Metadata } from "next";
import { SignOutButton } from "@/components/workspace/app-shell";
import { PageHeading, StatusLabel } from "@/components/workspace/page-parts";
import { leavePrivateArea } from "@/app/login/actions";
import {
  requireFinancialAccess,
  requireWorkspaceSettings,
} from "@/server/auth/access";
import { readExperiencePreferences } from "../experience-preferences";
import { PreferencesForm } from "./preferences-form";
import { HealthCommitmentForm } from "./health-commitment-form";
import { civilDateLabel } from "@/domain/finance/presentation.mts";

export const metadata: Metadata = { title: "Configurações | Code Finance" };

export default async function SettingsPage() {
  const { email, environment, googleEnabled } =
    await requireWorkspaceSettings();
  const { id } = await requireFinancialAccess();
  const {
    theme,
    period,
    density,
    insightDisplay,
    healthTarget,
    widgets,
    indicators,
    healthCommitmentDate,
  } = await readExperiencePreferences(id);
  return (
    <>
      <PageHeading
        title="Configurações"
        description="Gerencie a aparência e o acesso à sua instância."
      />
      <div className="grid items-start gap-5 2xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <PreferencesForm
          preferences={{
            theme,
            period,
            density,
            insightDisplay,
            healthTarget,
            widgets,
            indicators,
          }}
        />
        <div className="grid gap-5">
          <HealthCommitmentForm
            confirmed={
              healthCommitmentDate ? civilDateLabel(healthCommitmentDate) : null
            }
          />
          <div className="overflow-hidden rounded-panel border border-border bg-surface">
            <section
              id="perfil"
              aria-labelledby="perfil-titulo"
              className="scroll-mt-5 border-b border-border px-5 py-5 sm:px-6"
            >
              <h2
                id="perfil-titulo"
                className="text-lg font-semibold tracking-tight"
              >
                Perfil
              </h2>
              <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <dt className="text-sm text-muted-foreground">
                    E-mail da conta
                  </dt>
                  <dd className="mt-1 text-sm font-medium wrap-anywhere">
                    {email}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Ambiente</dt>
                  <dd className="mt-1 text-sm font-medium">
                    {environment === "development"
                      ? "Desenvolvimento"
                      : "Pessoal"}
                  </dd>
                </div>
              </dl>
            </section>
            <section
              aria-labelledby="acesso-titulo"
              className="px-5 py-5 sm:px-6"
            >
              <h2
                id="acesso-titulo"
                className="text-lg font-semibold tracking-tight"
              >
                Acesso
              </h2>
              <dl className="mt-2 divide-y divide-border">
                <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <dt className="text-sm font-medium">E-mail e senha</dt>
                  <dd>
                    <StatusLabel tone="positive">Método nativo</StatusLabel>
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <dt className="text-sm font-medium">Google OAuth</dt>
                  <dd>
                    <StatusLabel tone={googleEnabled ? "positive" : "muted"}>
                      {googleEnabled ? "Habilitado" : "Disponível futuramente"}
                    </StatusLabel>
                  </dd>
                </div>
              </dl>
              <div className="mt-4">
                <SignOutButton action={leavePrivateArea} />
              </div>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
