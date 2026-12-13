"use client";

import {
  Bell,
  BellOff,
  CheckCircle2,
  Download,
  Send,
  Share,
  Smartphone,
  Trash2,
} from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

const emptySubscribe = () => () => {};

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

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

export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => null);
  }, []);
  return null;
}

export function notifyServiceWorkerLogout() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.controller?.postMessage({
    type: "CODEFINANCE_CLEAR_PRIVATE",
  });
  // Best-effort revocation of this browser's Web Push subscription on logout
  // so a signed-out browser does not keep receiving notifications.
  if ("PushManager" in window) {
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (!sub) return;
        fetch("/api/private/push/subscribe", {
          method: "DELETE",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => null);
        return sub.unsubscribe().catch(() => false);
      })
      .catch(() => null);
  }
}

export function PwaInstallCard() {
  const [installEvent, setInstallEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const isStandalone = useSyncExternalStore(
    emptySubscribe,
    () =>
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true,
    () => false,
  );
  const isIos = useSyncExternalStore(
    emptySubscribe,
    () => /iPad|iPhone|iPod/.test(window.navigator.userAgent),
    () => false,
  );

  useEffect(() => {
    const handlePrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handlePrompt);
    return () =>
      window.removeEventListener("beforeinstallprompt", handlePrompt);
  }, []);

  async function triggerInstall() {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === "accepted") {
      setFeedback("Instalação iniciada no dispositivo.");
      setInstallEvent(null);
    }
  }

  return (
    <section className="overflow-hidden rounded-panel border border-border bg-surface shadow-xs">
      <header className="flex items-center gap-3 border-b border-border px-5 py-3.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
          <Smartphone size={16} aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-sm font-semibold tracking-tight sm:text-base">
            Aplicativo instalável (PWA)
          </h2>
          <p className="text-xs text-muted-foreground">
            Acesso direto pela tela inicial sem armazenar dados privados fora da
            rede.
          </p>
        </div>
      </header>
      <div className="space-y-3 px-5 py-4 text-xs leading-relaxed text-muted-foreground">
        {isStandalone ? (
          <p className="flex items-center gap-2 font-medium text-positive">
            <CheckCircle2 size={15} aria-hidden="true" />O Code Finance já está
            em execução como aplicativo instalado neste dispositivo.
          </p>
        ) : installEvent ? (
          <div className="space-y-2.5">
            <p>
              Este navegador suporta instalação direta do Code Finance na tela
              inicial.
            </p>
            <Button
              type="button"
              variant="primary"
              size="sm"
              className="gap-1.5"
              onClick={triggerInstall}
            >
              <Download size={14} aria-hidden="true" />
              Instalar Code Finance
            </Button>
          </div>
        ) : isIos ? (
          <div className="space-y-1.5 rounded-xl border border-border bg-background p-3">
            <p className="flex items-center gap-1.5 font-semibold text-foreground">
              <Share size={14} aria-hidden="true" />
              Como instalar no iPhone ou iPad (Safari)
            </p>
            <ol className="list-decimal space-y-1 pl-4">
              <li>
                Toque no botão <strong>Compartilhar</strong> na barra do Safari.
              </li>
              <li>
                Escolha <strong>Adicionar à Tela de Início</strong> e confirme.
              </li>
              <li>
                Abra o ícone do Code Finance pela tela inicial para habilitar
                notificações push no iOS.
              </li>
            </ol>
          </div>
        ) : (
          <p>
            Para instalar no Android ou desktop, abra o menu do navegador e
            selecione <strong>Instalar aplicativo</strong> ou{" "}
            <strong>Adicionar à tela inicial</strong>.
          </p>
        )}
        {feedback && (
          <p role="status" className="font-medium text-positive">
            {feedback}
          </p>
        )}
      </div>
    </section>
  );
}

export function PushDeviceControls({
  vapidConfigured,
  vapidPublicKey,
  devices,
  revokeAction,
}: {
  vapidConfigured: boolean;
  vapidPublicKey: string | null;
  devices: {
    id: string;
    deviceLabel: string;
    userAgentSummary: string | null;
    lastDeliveredAt: string | null;
  }[];
  revokeAction: (formData: FormData) => Promise<void>;
}) {
  const supported = useSyncExternalStore(
    emptySubscribe,
    () =>
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window,
    () => false,
  );
  const [isSubscribedHere, setIsSubscribedHere] = useState(false);
  const [currentEndpoint, setCurrentEndpoint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!supported) return;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        setIsSubscribedHere(Boolean(sub));
        setCurrentEndpoint(sub?.endpoint ?? null);
      })
      .catch(() => null);
  }, [supported]);

  async function enableOnThisDevice() {
    if (!supported || !vapidPublicKey) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setErrorMsg("Permissão de notificações não concedida neste navegador.");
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
      setStatusMsg(
        "Dispositivo registrado para Web Push. Recarregue para atualizar a lista.",
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Não foi possível ativar notificações neste dispositivo.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function disableOnThisDevice() {
    if (!supported) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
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
      setStatusMsg("Notificações desativadas neste dispositivo.");
    } catch {
      setErrorMsg("Não foi possível desativar neste dispositivo.");
    } finally {
      setBusy(false);
    }
  }

  async function sendTestPush(target?: {
    subscriptionId?: string;
    endpoint?: string | null;
  }) {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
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
        throw new Error(data.message || "Falha ao enviar teste.");
      }
      setStatusMsg(
        data.sent > 0
          ? "Notificação de teste enviada para o dispositivo selecionado."
          : "O dispositivo não recebeu o teste. Verifique se o push está ativo neste aparelho.",
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao enviar notificação.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 border-t border-border pt-4 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        {!vapidConfigured ? (
          <p className="text-muted-foreground">
            Web Push indisponível: configure{" "}
            <code className="font-mono">VAPID_PUBLIC_KEY</code> e{" "}
            <code className="font-mono">VAPID_PRIVATE_KEY</code> no servidor.
          </p>
        ) : !supported ? (
          <p className="text-muted-foreground">
            Este navegador não expõe a Push API neste contexto. No iOS, instale
            o aplicativo na Tela de Início primeiro.
          </p>
        ) : (
          <>
            {!isSubscribedHere ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="gap-1.5"
                disabled={busy}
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
                disabled={busy}
                onClick={disableOnThisDevice}
              >
                <BellOff size={14} aria-hidden="true" />
                Desativar neste dispositivo
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={busy || (!currentEndpoint && devices.length === 0)}
              onClick={() => sendTestPush({ endpoint: currentEndpoint })}
            >
              <Send size={14} aria-hidden="true" />
              Testar neste dispositivo
            </Button>
          </>
        )}
      </div>

      {statusMsg && (
        <p role="status" className="font-medium text-positive">
          {statusMsg}
        </p>
      )}
      {errorMsg && (
        <p role="alert" className="text-negative">
          {errorMsg}
        </p>
      )}

      {devices.length > 0 && (
        <div className="space-y-1.5">
          <p className="font-semibold text-foreground">
            Dispositivos registrados ({devices.length})
          </p>
          <ul className="divide-y divide-border rounded-xl border border-border bg-background">
            {devices.map((dev) => (
              <li
                key={dev.id}
                className="flex items-center justify-between gap-2 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">
                    {dev.deviceLabel}
                  </p>
                  <p className="text-[0.7rem] text-muted-foreground">
                    {dev.userAgentSummary ?? "Navegador"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => sendTestPush({ subscriptionId: dev.id })}
                    aria-label={`Enviar teste para ${dev.deviceLabel}`}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <Send size={13} aria-hidden="true" />
                  </Button>
                  <form action={revokeAction}>
                    <input type="hidden" name="subscriptionId" value={dev.id} />
                    <Button
                      type="submit"
                      variant="ghost"
                      size="sm"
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
        </div>
      )}
    </div>
  );
}
