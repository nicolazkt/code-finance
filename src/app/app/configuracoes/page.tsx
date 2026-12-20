import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Landmark, Lock, User } from "lucide-react";
import { PwaInstallCard } from "@/components/pwa/pwa-manager";
import { SignOutButton } from "@/components/workspace/app-shell";
import { PageHeading, StatusLabel } from "@/components/workspace/page-parts";
import { leavePrivateArea } from "@/app/login/actions";
import {
  requireFinancialAccess,
  requireWorkspaceSettings,
} from "@/server/auth/access";
import { readAutomationPreferences } from "@/server/data/notifications.mts";
import { readNanceAiPublicStatus } from "@/server/ai/nance-provider.mts";
import { readNancePreferencesAndUsage } from "@/server/data/nance-chat.mts";
import {
  listActivePushSubscriptions,
  readPublicVapidKey,
} from "@/server/notifications/web-push.mts";
import { readExperiencePreferences } from "../experience-preferences";
import { AutomationAndNotificationsPanel } from "./automation-form";
import { NanceAiSettingsPanel } from "./nance-ai-panel";
import { PreferencesForm } from "./preferences-form";
import { ProfileNameForm } from "./profile-name-form";
import { HealthCommitmentForm } from "./health-commitment-form";
import {
  civilDateLabel,
  timestampLabel,
} from "@/domain/finance/presentation.mts";

export const metadata: Metadata = { title: "Configurações | Code Finance" };

export default async function SettingsPage() {
  const { email, displayName, environment, googleEnabled } =
    await requireWorkspaceSettings();
  const { db, id } = await requireFinancialAccess();
  const [
    {
      theme,
      period,
      density,
      insightDisplay,
      healthTarget,
      widgets,
      indicators,
      healthCommitmentDate,
    },
    automation,
    devices,
    latestConnectionSync,
    nanceUsage,
  ] = await Promise.all([
    readExperiencePreferences(id),
    readAutomationPreferences(db, id),
    listActivePushSubscriptions(db, id),
    db.bankConnection.findFirst({
      where: { userId: id, lastSuccessfulSyncAt: { not: null } },
      orderBy: { lastSuccessfulSyncAt: "desc" },
      select: { lastSuccessfulSyncAt: true },
    }),
    readNancePreferencesAndUsage(db, id),
  ]);
  const nanceStatus = readNanceAiPublicStatus(process.env, environment);
  const vapidPublicKey = readPublicVapidKey(process.env);
  const cronEnvEnabled =
    process.env.CODEFINANCE_AUTO_SYNC_ENABLED === "true" &&
    Boolean(process.env.CRON_SECRET);

  const shortcutLinks = [
    {
      href: "/app/contas",
      label: "Contas e conexões bancárias",
      hint: "Conectar instituições, sincronizar e revisar saldos",
    },
    {
      href: "/app/cartoes",
      label: "Cartões de crédito",
      hint: "Renomear cartões e consultar faturas",
    },
    {
      href: "/app/investimentos",
      label: "Investimentos e liquidez",
      hint: "Confirmar condições de resgate por posição",
    },
    {
      href: "/app/transacoes/categorias",
      label: "Categorias e regras automáticas",
      hint: "Gerenciar regras personalizadas de classificação",
    },
  ];

  return (
    <>
      <PageHeading
        title="Configurações"
        description="Personalize a experiência, o painel inicial, a privacidade e suas conexões."
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
        <div className="min-w-0 space-y-5">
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
          <AutomationAndNotificationsPanel
            preferences={automation}
            cronEnvEnabled={cronEnvEnabled}
            vapidConfigured={Boolean(vapidPublicKey)}
            vapidPublicKey={vapidPublicKey}
            devices={devices.map((d) => ({
              id: d.id,
              deviceLabel: d.deviceLabel,
              userAgentSummary: d.userAgentSummary,
              lastDeliveredAt: d.lastDeliveredAt?.toISOString() ?? null,
              lastDeliveredLabel: d.lastDeliveredAt
                ? timestampLabel(d.lastDeliveredAt)
                : null,
            }))}
            lastAutoSyncLabel={
              automation.lastAutoSyncRunAt
                ? timestampLabel(automation.lastAutoSyncRunAt)
                : null
            }
            lastSuccessfulSyncLabel={
              latestConnectionSync?.lastSuccessfulSyncAt
                ? timestampLabel(latestConnectionSync.lastSuccessfulSyncAt)
                : null
            }
          />
        </div>
        <div className="min-w-0 space-y-5">
          <PwaInstallCard />
          {/* Contas e conexões */}
          <section className="overflow-hidden rounded-panel border border-border bg-surface shadow-xs">
            <header className="flex items-center gap-3 border-b border-border px-5 py-3.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
                <Landmark size={16} aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-semibold tracking-tight sm:text-base">
                  Contas e conexões
                </h2>
                <p className="text-xs text-muted-foreground">
                  Atalhos rápidos para gerenciar seus dados financeiros.
                </p>
              </div>
            </header>
            <ul className="divide-y divide-border">
              {shortcutLinks.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="flex min-h-13 items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-secondary/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">
                        {item.label}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {item.hint}
                      </p>
                    </div>
                    <ChevronRight
                      size={16}
                      aria-hidden="true"
                      className="shrink-0 text-muted-foreground"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          {/* Ajustes opcionais da previsão financeira (recolhível) */}
          <details
            id="obrigacoes"
            className="scroll-mt-20 overflow-hidden rounded-panel border border-border bg-surface shadow-xs"
          >
            <summary className="flex min-h-13 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 text-sm font-semibold tracking-tight hover:bg-secondary/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
              <span>Ajustes da previsão financeira (avançado)</span>
              <ChevronRight
                size={16}
                aria-hidden="true"
                className="shrink-0 text-muted-foreground"
              />
            </summary>
            <div className="border-t border-border px-5 py-4">
              <HealthCommitmentForm
                embedded
                confirmed={
                  healthCommitmentDate
                    ? civilDateLabel(healthCommitmentDate)
                    : null
                }
              />
            </div>
          </details>

          {/* Nance AI e privacidade */}
          <NanceAiSettingsPanel
            providerLabel={nanceStatus.providerLabel}
            allowedInEnvironment={nanceStatus.allowedInEnvironment}
            initialConsentGranted={nanceUsage.consentGranted}
            todayCalls={nanceUsage.todayCalls}
            dailyCallBudget={nanceUsage.dailyCallBudget}
          />

          {/* Segurança e privacidade */}
          <section
            aria-labelledby="acesso-titulo"
            className="overflow-hidden rounded-panel border border-border bg-surface shadow-xs"
          >
            <header className="flex items-center gap-3 border-b border-border px-5 py-3.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
                <Lock size={16} aria-hidden="true" />
              </span>
              <div>
                <h2
                  id="acesso-titulo"
                  className="text-sm font-semibold tracking-tight sm:text-base"
                >
                  Segurança e privacidade
                </h2>
                <p className="text-xs text-muted-foreground">
                  Autenticação e proteção de sessão.
                </p>
              </div>
            </header>
            <div className="divide-y divide-border px-5">
              <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="text-sm font-medium">E-mail e senha</span>
                <StatusLabel tone="positive">Método nativo</StatusLabel>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="text-sm font-medium">Google OAuth</span>
                <StatusLabel tone={googleEnabled ? "positive" : "muted"}>
                  {googleEnabled ? "Habilitado" : "Disponível futuramente"}
                </StatusLabel>
              </div>
              <div className="py-3.5">
                <SignOutButton action={leavePrivateArea} />
              </div>
            </div>
          </section>

          {/* Perfil */}
          <section
            id="perfil"
            aria-labelledby="perfil-titulo"
            className="scroll-mt-5 overflow-hidden rounded-panel border border-border bg-surface shadow-xs"
          >
            <header className="flex items-center gap-3 border-b border-border px-5 py-3.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
                <User size={16} aria-hidden="true" />
              </span>
              <h2
                id="perfil-titulo"
                className="text-sm font-semibold tracking-tight sm:text-base"
              >
                Perfil
              </h2>
            </header>
            <div className="divide-y divide-border px-5 text-sm">
              <ProfileNameForm initialDisplayName={displayName} />
              <dl className="divide-y divide-border">
                <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <dt className="text-muted-foreground">E-mail da conta</dt>
                  <dd className="font-medium wrap-anywhere">{email}</dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <dt className="text-muted-foreground">Ambiente</dt>
                  <dd className="font-medium">
                    {environment === "development"
                      ? "Desenvolvimento"
                      : "Pessoal"}
                  </dd>
                </div>
              </dl>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
