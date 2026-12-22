"use client";

import {
  Bell,
  BellOff,
  CheckCircle2,
  ChevronDown,
  Clock,
  RefreshCw,
  Send,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import {
  useActionState,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fieldStyle } from "@/components/workspace/financial-ui";
import { cn } from "@/lib/utils";
import {
  revokePushDeviceAction,
  saveAutomationPreferencesAction,
} from "../always-on-actions";

const emptySubscribe = () => () => {};

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function SettingsCard({
  id,
  icon,
  title,
  description,
  trailing,
  children,
}: {
  id?: string;
  icon: React.ReactNode;
  title: string;
  description?: string;
  trailing?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-20 overflow-hidden rounded-panel border border-border bg-surface shadow-xs"
    >
      <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
            {icon}
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold tracking-tight text-foreground sm:text-base">
              {title}
            </h2>
            {description && (
              <p className="text-xs text-muted-foreground">{description}</p>
            )}
          </div>
        </div>
        {trailing && <div className="shrink-0">{trailing}</div>}
      </header>
      <div className="divide-y divide-border">{children}</div>
    </section>
  );
}

function PillSwitch({
  name,
  checked,
  label,
  onChange,
}: {
  name: string;
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="inline-flex min-h-11 cursor-pointer items-center select-none">
      <span className="relative inline-flex h-6 w-11 shrink-0 items-center">
        <input
          type="checkbox"
          name={name}
          checked={checked}
          aria-label={label}
          onChange={(event) => onChange(event.target.checked)}
          className="peer absolute inset-0 z-10 m-0 size-full cursor-pointer opacity-0"
        />
        <span
          aria-hidden="true"
          className="h-6 w-11 rounded-full bg-border peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring motion-safe:transition-colors motion-safe:duration-[var(--duration-fast)]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0.5 size-5 rounded-full bg-white shadow-xs peer-checked:translate-x-5 motion-safe:transition-transform motion-safe:duration-[var(--duration-fast)] motion-safe:ease-[var(--ease-standard)]"
        />
      </span>
    </label>
  );
}

function SwitchSettingRow({
  name,
  label,
  hint,
  checked,
  onChange,
  badge,
}: {
  name: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  badge?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium text-foreground">{label}</p>
          {badge}
        </div>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          {hint}
        </p>
      </div>
      <PillSwitch
        name={name}
        checked={checked}
        label={label}
        onChange={onChange}
      />
    </div>
  );
}

const syncStatusLabels: Record<string, string> = {
  completed: "Concluída",
  partial: "Parcial",
  failed: "Com falha",
  "skipped-duplicate": "Já executada na janela",
  "skipped-locked": "Em andamento",
  disabled: "Desativada",
  "no-connections": "Sem conexões",
};

export function AutomationAndNotificationsPanel({
  preferences,
  cronEnvEnabled,
  vapidConfigured,
  vapidPublicKey,
  devices,
  lastAutoSyncLabel,
  lastSuccessfulSyncLabel,
}: {
  preferences: {
    autoSyncEnabled: boolean;
    lastAutoSyncStatus: string | null;
    pushEnabled: boolean;
    notifySubscriptions: boolean;
    notifyBills: boolean;
    notifyBudgets: boolean;
    notifyGoals: boolean;
    notifySync: boolean;
    notifySyncSuccess: boolean;
    notifyIntelligence: boolean;
    dailyDigestEnabled: boolean;
    quietHoursEnabled: boolean;
    quietHoursStart: number;
    quietHoursEnd: number;
    detailedPushAllowed: boolean;
  };
  cronEnvEnabled: boolean;
  vapidConfigured: boolean;
  vapidPublicKey: string | null;
  devices: {
    id: string;
    deviceLabel: string;
    userAgentSummary: string | null;
    lastDeliveredAt: string | null;
    lastDeliveredLabel: string | null;
  }[];
  lastAutoSyncLabel: string | null;
  lastSuccessfulSyncLabel: string | null;
}) {
  const [feedback, action, pending] = useActionState(
    saveAutomationPreferencesAction,
    {},
  );

  const [state, setState] = useState({
    autoSyncEnabled: preferences.autoSyncEnabled,
    pushEnabled: preferences.pushEnabled,
    notifySubscriptions: preferences.notifySubscriptions,
    notifyBills: preferences.notifyBills,
    notifyBudgets: preferences.notifyBudgets,
    notifyGoals: preferences.notifyGoals,
    notifySync: preferences.notifySync,
    notifySyncSuccess: preferences.notifySyncSuccess,
    notifyIntelligence: preferences.notifyIntelligence,
    dailyDigestEnabled: preferences.dailyDigestEnabled,
    quietHoursEnabled: preferences.quietHoursEnabled,
    detailedPushAllowed: preferences.detailedPushAllowed,
  });

  const pushSupported = useSyncExternalStore(
    emptySubscribe,
    () =>
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window,
    () => false,
  );
  const [isSubscribedHere, setIsSubscribedHere] = useState(false);
  const [currentEndpoint, setCurrentEndpoint] = useState<string | null>(null);
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [deviceMsg, setDeviceMsg] = useState<string | null>(null);
  const [deviceError, setDeviceError] = useState<string | null>(null);

  useEffect(() => {
    if (!pushSupported) return;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        setIsSubscribedHere(Boolean(sub));
        setCurrentEndpoint(sub?.endpoint ?? null);
      })
      .catch(() => null);
  }, [pushSupported]);

  const activeAlertCount = [
    state.notifySubscriptions,
    state.notifyBills,
    state.notifyBudgets,
    state.notifyGoals,
    state.notifySync,
    state.notifyIntelligence,
  ].filter(Boolean).length;

  async function enableOnThisDevice() {
    if (!pushSupported || !vapidPublicKey) return;
    setDeviceBusy(true);
    setDeviceError(null);
    setDeviceMsg(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setDeviceError(
          "Permissão de notificações não concedida neste navegador.",
        );
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      const sub =
        existing ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        }));
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error("Chaves Web Push indisponíveis.");
      }
      const res = await fetch("/api/private/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
          deviceLabel: /iPhone|iPad/i.test(navigator.userAgent)
            ? "iPhone / iPad"
            : /Android/i.test(navigator.userAgent)
              ? "Android"
              : "Computador",
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || "Falha ao registrar dispositivo.");
      }
      setIsSubscribedHere(true);
      setCurrentEndpoint(json.endpoint);
      setDeviceMsg(
        "Dispositivo conectado para Web Push. Recarregue para atualizar a lista.",
      );
    } catch (err) {
      setDeviceError(
        err instanceof Error
          ? err.message
          : "Não foi possível ativar notificações neste dispositivo.",
      );
    } finally {
      setDeviceBusy(false);
    }
  }

  async function disableOnThisDevice() {
    if (!pushSupported) return;
    setDeviceBusy(true);
    setDeviceError(null);
    setDeviceMsg(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/private/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setIsSubscribedHere(false);
      setCurrentEndpoint(null);
      setDeviceMsg("Notificações removidas deste dispositivo.");
    } catch {
      setDeviceError("Não foi possível desativar neste dispositivo.");
    } finally {
      setDeviceBusy(false);
    }
  }

  async function sendTestPush(target?: {
    subscriptionId?: string;
    endpoint?: string | null;
  }) {
    setDeviceBusy(true);
    setDeviceError(null);
    setDeviceMsg(null);
    try {
      const payload: { subscriptionId?: string; endpoint?: string } = {};
      if (target?.subscriptionId) {
        payload.subscriptionId = target.subscriptionId;
      } else if (target?.endpoint) {
        payload.endpoint = target.endpoint;
      } else if (currentEndpoint) {
        payload.endpoint = currentEndpoint;
      } else if (devices[0]) {
        payload.subscriptionId = devices[0].id;
      }
      const res = await fetch("/api/private/push/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 404 && data.error === "device-not-found") {
        setIsSubscribedHere(false);
        setCurrentEndpoint(null);
      }
      if (!res.ok) {
        throw new Error(
          data.message || "Falha ao enviar notificação de teste.",
        );
      }
      setDeviceMsg(
        data.sent > 0
          ? "Notificação de teste enviada ao dispositivo selecionado."
          : "O dispositivo não recebeu o teste. Verifique se o push está ativo.",
      );
    } catch (err) {
      setDeviceError(
        err instanceof Error ? err.message : "Erro ao enviar teste.",
      );
    } finally {
      setDeviceBusy(false);
    }
  }

  const autoSyncActive = state.autoSyncEnabled && cronEnvEnabled;

  return (
    <div id="notificacoes" className="scroll-mt-20 space-y-5">
      {/* 1. Resumo compacto */}
      <section
        aria-label="Resumo de sincronização e notificações"
        className="overflow-hidden rounded-panel border border-border bg-surface shadow-xs"
      >
        <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
              <Bell size={16} aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-foreground sm:text-base">
                Sincronização e notificações
              </h2>
              <p className="text-xs text-muted-foreground">
                Resumo da automação diária e do canal de alertas no seu perfil.
              </p>
            </div>
          </div>
        </header>
        <div className="grid grid-cols-2 gap-2.5 p-4 sm:grid-cols-4 sm:gap-3">
          <div className="min-w-0 rounded-xl border border-border bg-background/70 p-3">
            <p className="truncate text-[0.7rem] font-medium text-muted-foreground">
              Sincronização diária
            </p>
            <div className="mt-1.5">
              <Badge tone={autoSyncActive ? "positive" : "neutral"}>
                {autoSyncActive
                  ? "Ativa"
                  : state.autoSyncEnabled
                    ? "Pendente"
                    : "Desativada"}
              </Badge>
            </div>
          </div>
          <div className="min-w-0 rounded-xl border border-border bg-background/70 p-3">
            <p className="truncate text-[0.7rem] font-medium text-muted-foreground">
              Notificações push
            </p>
            <div className="mt-1.5">
              <Badge tone={state.pushEnabled ? "positive" : "neutral"}>
                {state.pushEnabled ? "Ativas" : "Desativadas"}
              </Badge>
            </div>
          </div>
          <div className="min-w-0 rounded-xl border border-border bg-background/70 p-3">
            <p className="truncate text-[0.7rem] font-medium text-muted-foreground">
              Dispositivos
            </p>
            <p className="mt-1 truncate text-sm font-semibold tracking-tight text-foreground tabular-nums">
              {devices.length}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                {devices.length === 1 ? "conectado" : "conectados"}
              </span>
            </p>
          </div>
          <div className="min-w-0 rounded-xl border border-border bg-background/70 p-3">
            <p className="truncate text-[0.7rem] font-medium text-muted-foreground">
              Próxima janela
            </p>
            <p className="mt-1 truncate text-sm font-semibold tracking-tight text-foreground tabular-nums">
              {autoSyncActive ? "09h–10h" : "Pausada"}
            </p>
            <p className="truncate text-[0.68rem] text-muted-foreground">
              {lastSuccessfulSyncLabel
                ? `Última: ${lastSuccessfulSyncLabel}`
                : "Sem coleta"}
            </p>
          </div>
        </div>
      </section>

      <form action={action} aria-busy={pending} className="space-y-5">
        {/* 2. Sincronização diária */}
        <SettingsCard
          icon={<RefreshCw size={16} aria-hidden="true" />}
          title="Sincronização diária"
          description="Importa automaticamente os dados já atualizados pelo Meu Pluggy."
        >
          <SwitchSettingRow
            name="autoSyncEnabled"
            label="Atualização automática diária"
            hint="Executa uma vez por dia na janela aproximada da manhã (horário de Brasília, UTC-3)."
            checked={state.autoSyncEnabled}
            onChange={(checked) =>
              setState((prev) => ({ ...prev, autoSyncEnabled: checked }))
            }
          />
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-5 py-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary/40 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
              <span>Detalhes da sincronização e execução manual</span>
              <ChevronDown
                size={15}
                aria-hidden="true"
                className="shrink-0 transition-transform duration-[var(--duration-fast)] group-open:rotate-180"
              />
            </summary>
            <div className="space-y-3 border-t border-border bg-background/60 px-5 py-3.5 text-xs">
              <dl className="grid gap-2 sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Estado do servidor</dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    {cronEnvEnabled
                      ? "Agendamento habilitado"
                      : "Aguardando variáveis de produção"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    Última execução agendada
                  </dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    {lastAutoSyncLabel
                      ? `${lastAutoSyncLabel} (${syncStatusLabels[preferences.lastAutoSyncStatus ?? ""] ?? preferences.lastAutoSyncStatus ?? "registrada"})`
                      : "Nenhuma execução agendada ainda"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    Última coleta bem-sucedida
                  </dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    {lastSuccessfulSyncLabel ?? "Ainda não registrada"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Janela aproximada</dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    09h00–09h59 (UTC-3, plano Hobby)
                  </dd>
                </div>
              </dl>
              <div className="pt-1">
                <Link
                  href="/app/contas"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary/60"
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  Abrir sincronização manual em Contas
                </Link>
              </div>
            </div>
          </details>
        </SettingsCard>

        {/* 3. Notificações push */}
        <SettingsCard
          icon={<Bell size={16} aria-hidden="true" />}
          title="Notificações push"
          description="Receba avisos importantes no celular sem depender de serviços pagos."
          trailing={
            <Badge
              tone={state.detailedPushAllowed ? "warning" : "accent"}
              className="hidden sm:inline-flex"
            >
              <Shield size={11} aria-hidden="true" />
              {state.detailedPushAllowed
                ? "Detalhes permitidos"
                : "Privacidade genérica"}
            </Badge>
          }
        >
          <SwitchSettingRow
            name="pushEnabled"
            label="Ativar notificações push neste perfil"
            hint="Habilita envios para os dispositivos autorizados abaixo."
            checked={state.pushEnabled}
            onChange={(checked) =>
              setState((prev) => ({ ...prev, pushEnabled: checked }))
            }
          />
          <div className="space-y-3 px-5 py-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-medium text-foreground">
                  Estado deste aparelho:
                </span>
                {!vapidConfigured ? (
                  <Badge tone="neutral">VAPID não configurado</Badge>
                ) : !pushSupported ? (
                  <Badge tone="neutral">Indisponível neste navegador</Badge>
                ) : isSubscribedHere ? (
                  <Badge tone="positive">
                    <CheckCircle2 size={11} aria-hidden="true" />
                    Conectado
                  </Badge>
                ) : (
                  <Badge tone="neutral">Não ativado</Badge>
                )}
              </div>
              <span className="text-[0.7rem] text-muted-foreground sm:hidden">
                {state.detailedPushAllowed
                  ? "Detalhes contextuais ativos"
                  : "Tela bloqueada genérica"}
              </span>
            </div>

            {vapidConfigured && pushSupported ? (
              <div className="flex flex-wrap items-center gap-2">
                {!isSubscribedHere ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    className="gap-1.5"
                    disabled={deviceBusy}
                    onClick={enableOnThisDevice}
                  >
                    <Bell size={14} aria-hidden="true" />
                    Ativar push neste dispositivo
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    disabled={deviceBusy}
                    onClick={disableOnThisDevice}
                  >
                    <BellOff size={14} aria-hidden="true" />
                    Remover deste dispositivo
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  disabled={
                    deviceBusy || (!currentEndpoint && devices.length === 0)
                  }
                  onClick={() => sendTestPush({ endpoint: currentEndpoint })}
                >
                  <Send size={14} aria-hidden="true" />
                  Testar neste dispositivo
                </Button>
              </div>
            ) : !vapidConfigured ? (
              <p className="text-muted-foreground">
                Configure as chaves VAPID no servidor para habilitar o envio de
                notificações push.
              </p>
            ) : (
              <p className="text-muted-foreground">
                No iPhone ou iPad, instale o Code Finance na Tela de Início pelo
                Safari para liberar a Push API.
              </p>
            )}

            {deviceMsg && (
              <p role="status" className="font-medium text-positive">
                {deviceMsg}
              </p>
            )}
            {deviceError && (
              <p role="alert" className="text-negative">
                {deviceError}
              </p>
            )}
          </div>
        </SettingsCard>

        {/* 4. Tipos de alertas (expansível e limpo) */}
        <section className="overflow-hidden rounded-panel border border-border bg-surface shadow-xs">
          <details className="group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-secondary/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
                  <SlidersHorizontal size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold tracking-tight text-foreground sm:text-base">
                    Tipos de alertas
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Escolha quais eventos geram avisos na central e no push.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge tone="accent">{activeAlertCount} de 6 ativos</Badge>
                <ChevronDown
                  size={16}
                  aria-hidden="true"
                  className="text-muted-foreground transition-transform duration-[var(--duration-fast)] group-open:rotate-180"
                />
              </div>
            </summary>
            <div className="divide-y divide-border border-t border-border">
              <SwitchSettingRow
                name="notifySubscriptions"
                label="Assinaturas e recorrências"
                hint="Cobranças próximas, mudanças de preço e possíveis duplicidades."
                checked={state.notifySubscriptions}
                onChange={(checked) =>
                  setState((prev) => ({
                    ...prev,
                    notifySubscriptions: checked,
                  }))
                }
              />
              <SwitchSettingRow
                name="notifyBills"
                label="Cartões e compromissos"
                hint="Faturas em aberto próximas do vencimento e obrigações."
                checked={state.notifyBills}
                onChange={(checked) =>
                  setState((prev) => ({ ...prev, notifyBills: checked }))
                }
              />
              <SwitchSettingRow
                name="notifyBudgets"
                label="Orçamentos"
                hint="Aproximação do teto mensal, excesso e ritmo acelerado."
                checked={state.notifyBudgets}
                onChange={(checked) =>
                  setState((prev) => ({ ...prev, notifyBudgets: checked }))
                }
              />
              <SwitchSettingRow
                name="notifyGoals"
                label="Metas e planejamento"
                hint="Marcos de progresso, prazos próximos e risco de déficit."
                checked={state.notifyGoals}
                onChange={(checked) =>
                  setState((prev) => ({ ...prev, notifyGoals: checked }))
                }
              />
              <SwitchSettingRow
                name="notifySync"
                label="Alertas de sincronização"
                hint="Consentimento expirado, falhas ou dados desatualizados."
                checked={state.notifySync}
                onChange={(checked) =>
                  setState((prev) => ({ ...prev, notifySync: checked }))
                }
              />
              <SwitchSettingRow
                name="notifyIntelligence"
                label="Inteligência financeira (Nance)"
                hint="Variações relevantes nas despesas e cobertura dos cartões."
                checked={state.notifyIntelligence}
                onChange={(checked) =>
                  setState((prev) => ({
                    ...prev,
                    notifyIntelligence: checked,
                  }))
                }
              />
            </div>
          </details>
        </section>

        {/* 5. Preferências de entrega */}
        <SettingsCard
          icon={<Clock size={16} aria-hidden="true" />}
          title="Preferências de entrega"
          description="Controle frequência, horário silencioso e privacidade na tela bloqueada."
        >
          <SwitchSettingRow
            name="notifySyncSuccess"
            label="Avisar quando a sincronização concluir"
            hint="Opcional — desativado por padrão para evitar ruído diário."
            checked={state.notifySyncSuccess}
            onChange={(checked) =>
              setState((prev) => ({ ...prev, notifySyncSuccess: checked }))
            }
          />
          <SwitchSettingRow
            name="dailyDigestEnabled"
            label="Agrupar em resumo diário"
            hint="Reúne múltiplos acontecimentos do dia em um único aviso."
            checked={state.dailyDigestEnabled}
            onChange={(checked) =>
              setState((prev) => ({ ...prev, dailyDigestEnabled: checked }))
            }
          />
          <div className="space-y-3 px-5 py-3">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  Horário silencioso
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  Adia envios push no intervalo escolhido (horário de Brasília).
                </p>
              </div>
              <PillSwitch
                name="quietHoursEnabled"
                label="Horário silencioso"
                checked={state.quietHoursEnabled}
                onChange={(checked) =>
                  setState((prev) => ({ ...prev, quietHoursEnabled: checked }))
                }
              />
            </div>
            <div
              className={cn(
                "grid grid-cols-2 gap-3 rounded-xl border border-border bg-background/70 p-3 text-xs",
                !state.quietHoursEnabled && "opacity-55",
              )}
            >
              <label className="min-w-0 space-y-1">
                <span className="block font-medium text-muted-foreground">
                  Início
                </span>
                <select
                  name="quietHoursStart"
                  defaultValue={String(preferences.quietHoursStart)}
                  className={cn(fieldStyle, "min-w-0")}
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, "0")}:00
                    </option>
                  ))}
                </select>
              </label>
              <label className="min-w-0 space-y-1">
                <span className="block font-medium text-muted-foreground">
                  Término
                </span>
                <select
                  name="quietHoursEnd"
                  defaultValue={String(preferences.quietHoursEnd)}
                  className={cn(fieldStyle, "min-w-0")}
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, "0")}:00
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          <SwitchSettingRow
            name="detailedPushAllowed"
            label="Permitir detalhes contextuais no push"
            hint="Desativado por padrão: exibe apenas avisos genéricos sem valores nem estabelecimentos."
            checked={state.detailedPushAllowed}
            onChange={(checked) =>
              setState((prev) => ({ ...prev, detailedPushAllowed: checked }))
            }
          />
        </SettingsCard>

        {/* Barra de salvamento coerente com PreferencesForm */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-border bg-surface px-5 py-4 shadow-panel">
          <div className="min-w-0">
            {feedback.message ? (
              <p
                role="status"
                className={
                  feedback.ok
                    ? "text-sm font-medium text-positive"
                    : "text-sm text-negative"
                }
              >
                {feedback.message}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Alterações de automação e alertas valem imediatamente na conta.
              </p>
            )}
          </div>
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? "Salvando…" : "Salvar automação e alertas"}
          </Button>
        </div>
      </form>

      {/* 6. Dispositivos autorizados */}
      <SettingsCard
        icon={<Smartphone size={16} aria-hidden="true" />}
        title="Dispositivos autorizados"
        description="Gerencie onde o Code Finance pode entregar notificações push."
        trailing={
          <Badge tone={devices.length > 0 ? "positive" : "neutral"}>
            {devices.length} {devices.length === 1 ? "ativo" : "ativos"}
          </Badge>
        }
      >
        {devices.length === 0 ? (
          <div className="px-5 py-4 text-xs text-muted-foreground">
            Nenhum dispositivo registrado ainda. Use{" "}
            <strong className="font-medium text-foreground">
              Ativar push neste dispositivo
            </strong>{" "}
            acima quando desejar receber alertas no aparelho atual.
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {devices.map((dev, idx) => (
              <li
                key={dev.id}
                className="flex items-center justify-between gap-3 px-5 py-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium text-foreground">
                      {dev.deviceLabel}
                    </p>
                    {idx === 0 && isSubscribedHere && (
                      <Badge tone="accent">Este aparelho</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {dev.userAgentSummary ?? "Navegador"}
                    {dev.lastDeliveredLabel
                      ? ` · Último envio: ${dev.lastDeliveredLabel}`
                      : " · Sem envios ainda"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={deviceBusy}
                    onClick={() => sendTestPush({ subscriptionId: dev.id })}
                    aria-label={`Enviar teste para ${dev.deviceLabel}`}
                    className="gap-1 text-muted-foreground hover:text-foreground"
                  >
                    <Send size={13} aria-hidden="true" />
                    <span className="hidden sm:inline">Testar</span>
                  </Button>
                  <form action={revokePushDeviceAction}>
                    <input type="hidden" name="subscriptionId" value={dev.id} />
                    <Button
                      type="submit"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remover dispositivo ${dev.deviceLabel}`}
                      className="text-muted-foreground hover:text-negative"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </Button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SettingsCard>
    </div>
  );
}
