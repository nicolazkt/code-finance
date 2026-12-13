"use client";

import { Bell, Clock, RefreshCw, Shield } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { PushDeviceControls } from "@/components/pwa/pwa-manager";
import {
  revokePushDeviceAction,
  saveAutomationPreferencesAction,
} from "../always-on-actions";

type SwitchRowProps = {
  name: string;
  label: string;
  description: string;
  defaultChecked: boolean;
};

function ToggleRow({
  name,
  label,
  description,
  defaultChecked,
}: SwitchRowProps) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
      <span className="min-w-0">
        <span className="block text-sm font-medium text-foreground">
          {label}
        </span>
        <span className="block text-xs leading-relaxed text-muted-foreground">
          {description}
        </span>
      </span>
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="size-5 shrink-0 cursor-pointer rounded accent-primary"
      />
    </label>
  );
}

export function AutomationAndNotificationsPanel({
  preferences,
  cronEnvEnabled,
  vapidConfigured,
  vapidPublicKey,
  devices,
  lastAutoSyncLabel,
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
  }[];
  lastAutoSyncLabel: string | null;
}) {
  const [feedback, action, pending] = useActionState(
    saveAutomationPreferencesAction,
    {},
  );

  return (
    <section
      id="notificacoes"
      className="scroll-mt-20 overflow-hidden rounded-panel border border-border bg-surface shadow-xs"
    >
      <header className="flex items-center gap-3 border-b border-border px-5 py-3.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
          <Bell size={16} aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-sm font-semibold tracking-tight sm:text-base">
            Sincronização automática e notificações
          </h2>
          <p className="text-xs text-muted-foreground">
            Automação diária compatível com o plano Hobby, central de alertas e
            Web Push privado.
          </p>
        </div>
      </header>

      <div className="space-y-5 px-5 py-4">
        <form action={action} aria-busy={pending} className="space-y-4">
          {/* Automação diária */}
          <div className="rounded-xl border border-border bg-background px-4 py-2">
            <p className="flex items-center gap-1.5 pt-2 text-xs font-semibold text-foreground">
              <RefreshCw size={13} aria-hidden="true" />
              Sincronização diária (Meu Pluggy)
            </p>
            <ToggleRow
              name="autoSyncEnabled"
              label="Ativar sincronização automática diária"
              description={
                cronEnvEnabled
                  ? "Importa diariamente na janela aproximada entre 09h00 e 09h59 (horário de Fortaleza/Brasília, UTC-3) os dados já disponibilizados pelo Meu Pluggy."
                  : "Preferência salva; requer CODEFINANCE_AUTO_SYNC_ENABLED=true e CRON_SECRET no servidor para executar."
              }
              defaultChecked={preferences.autoSyncEnabled}
            />
            <p className="pb-2 text-[0.72rem] leading-relaxed text-muted-foreground">
              {lastAutoSyncLabel
                ? `Última execução agendada: ${lastAutoSyncLabel} (${preferences.lastAutoSyncStatus ?? "registrada"}).`
                : "Nenhuma execução agendada registrada ainda."}{" "}
              O plano Hobby da Vercel executa uma vez por dia com janela
              aproximada (sem garantia de minuto exato).
            </p>
          </div>

          {/* Web Push & Categorias */}
          <div className="divide-y divide-border rounded-xl border border-border bg-background px-4">
            <ToggleRow
              name="pushEnabled"
              label="Notificações push neste perfil"
              description="Permite enviar alertas Web Push para os dispositivos autorizados abaixo."
              defaultChecked={preferences.pushEnabled}
            />
            <ToggleRow
              name="notifySubscriptions"
              label="Assinaturas e recorrências"
              description="Próximas cobranças, alterações de preço, novas recorrências e possíveis duplicidades."
              defaultChecked={preferences.notifySubscriptions}
            />
            <ToggleRow
              name="notifyBills"
              label="Cartões e compromissos"
              description="Faturas próximas do vencimento e compromissos conhecidos."
              defaultChecked={preferences.notifyBills}
            />
            <ToggleRow
              name="notifyBudgets"
              label="Orçamentos"
              description="Aproximação do limite, limite ultrapassado e ritmo com risco de excesso."
              defaultChecked={preferences.notifyBudgets}
            />
            <ToggleRow
              name="notifyGoals"
              label="Metas e planejamento"
              description="Marcos de progresso, meta concluída, prazo próximo e risco de incompatibilidade."
              defaultChecked={preferences.notifyGoals}
            />
            <ToggleRow
              name="notifySync"
              label="Alertas de sincronização"
              description="Falhas, consentimento expirado ou dados bancários desatualizados."
              defaultChecked={preferences.notifySync}
            />
            <ToggleRow
              name="notifySyncSuccess"
              label="Avisar também quando a sincronização concluir"
              description="Opcional — desativado por padrão para evitar ruído diário."
              defaultChecked={preferences.notifySyncSuccess}
            />
            <ToggleRow
              name="notifyIntelligence"
              label="Inteligência financeira (Nance)"
              description="Mudanças materiais nas despesas e nos indicadores observados."
              defaultChecked={preferences.notifyIntelligence}
            />
            <ToggleRow
              name="dailyDigestEnabled"
              label="Agrupar em resumo diário"
              description="Quando houver múltiplos acontecimentos no mesmo dia, envia um único aviso consolidado."
              defaultChecked={preferences.dailyDigestEnabled}
            />
          </div>

          {/* Horário silencioso */}
          <div className="space-y-3 rounded-xl border border-border bg-background px-4 py-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Clock size={13} aria-hidden="true" />
              Horário silencioso (horário de Brasília)
            </p>
            <ToggleRow
              name="quietHoursEnabled"
              label="Silenciar notificações push no intervalo escolhido"
              description="Adia envios push no intervalo silencioso mantendo os avisos na central. Como o plano Hobby executa uma vez ao dia (09h00–09h59 BRT), avisos adiados só são recuperados na próxima execução disponível dentro da validade do alerta."
              defaultChecked={preferences.quietHoursEnabled}
            />
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="block font-medium text-muted-foreground">
                  Início (hora)
                </span>
                <select
                  name="quietHoursStart"
                  defaultValue={String(preferences.quietHoursStart)}
                  className="min-h-10 w-full rounded-control border border-input bg-surface px-3 text-sm"
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, "0")}:00
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="block font-medium text-muted-foreground">
                  Término (hora)
                </span>
                <select
                  name="quietHoursEnd"
                  defaultValue={String(preferences.quietHoursEnd)}
                  className="min-h-10 w-full rounded-control border border-input bg-surface px-3 text-sm"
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

          {/* Privacidade na tela bloqueada */}
          <div className="rounded-xl border border-border bg-background px-4 py-2">
            <p className="flex items-center gap-1.5 pt-2 text-xs font-semibold text-foreground">
              <Shield size={13} aria-hidden="true" />
              Privacidade das mensagens push
            </p>
            <ToggleRow
              name="detailedPushAllowed"
              label="Permitir detalhes contextuais fora da tela bloqueada"
              description="Desativado por padrão: mensagens push exibem textos genéricos sem valores, nomes de estabelecimentos ou descrições privadas. Mesmo quando ativado, respeita a ocultação de valores."
              defaultChecked={preferences.detailedPushAllowed}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={pending}
            >
              {pending ? "Salvando…" : "Salvar automação e alertas"}
            </Button>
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
          </div>
        </form>

        <PushDeviceControls
          vapidConfigured={vapidConfigured}
          vapidPublicKey={vapidPublicKey}
          devices={devices}
          revokeAction={revokePushDeviceAction}
        />
      </div>
    </section>
  );
}
