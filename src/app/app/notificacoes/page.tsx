import type { Metadata } from "next";
import Link from "next/link";
import {
  Archive,
  Bell,
  Check,
  CheckCheck,
  Settings,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NANCE_IDENTITY, NanceAvatar } from "@/components/workspace/nance";
import { PageHeading } from "@/components/workspace/page-parts";
import {
  notificationCategoryLabels,
  type NotificationCategory,
} from "@/domain/finance/notifications.mts";
import { timestampLabel } from "@/domain/finance/presentation.mts";
import { requireFinancialAccess } from "@/server/auth/access";
import {
  countUnreadNotifications,
  listNotifications,
} from "@/server/data/notifications.mts";
import { handleNotificationAction } from "../always-on-actions";
import {
  AnalysisEmpty,
  AnalysisLink,
  AnalysisPanel,
} from "../experience-analysis-ui";
import { readExperiencePreferences } from "../experience-preferences";

export const metadata: Metadata = { title: "Notificações | Code Finance" };

const severityTone = {
  info: "accent" as const,
  warning: "warning" as const,
  critical: "negative" as const,
  positive: "positive" as const,
};

const categoryTabs: { key: string; label: string }[] = [
  { key: "all", label: "Todas" },
  ...Object.entries(notificationCategoryLabels).map(([key, label]) => ({
    key,
    label,
  })),
];

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{
    categoria?: string | string[];
    naoLidas?: string | string[];
  }>;
}) {
  const owner = await requireFinancialAccess();
  const [{ hidden }, params] = await Promise.all([
    readExperiencePreferences(owner.id),
    searchParams,
  ]);
  const single = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;
  const activeCategory = single(params.categoria) ?? "all";
  const unreadOnly = single(params.naoLidas) === "1";

  const [items, unreadCount] = await Promise.all([
    listNotifications(owner.db, owner.id, {
      category: activeCategory,
      unreadOnly,
      valuesHidden: hidden,
    }),
    countUnreadNotifications(owner.db, owner.id),
  ]);

  const buildHref = (cat: string, onlyUnread: boolean) => {
    const sp = new URLSearchParams();
    if (cat !== "all") sp.set("categoria", cat);
    if (onlyUnread) sp.set("naoLidas", "1");
    const q = sp.toString();
    return q ? `/app/notificacoes?${q}` : "/app/notificacoes";
  };

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeading
          title="Central de notificações"
          description={`Acontecimentos financeiros relevantes comunicados pelo ${NANCE_IDENTITY.name}.`}
        />
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {unreadCount > 0 && (
            <form action={handleNotificationAction}>
              <input type="hidden" name="action" value="read_all" />
              <Button
                type="submit"
                variant="outline"
                size="sm"
                className="gap-1.5"
              >
                <CheckCheck size={15} aria-hidden="true" />
                Marcar todas como lidas
              </Button>
            </form>
          )}
          <Link
            href="/app/configuracoes#notificacoes"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-control border border-border bg-surface px-3.5 text-xs font-medium text-foreground hover:bg-secondary"
          >
            <Settings size={14} aria-hidden="true" />
            Preferências
          </Link>
        </div>
      </div>

      {/* Filtros por categoria e não lidas */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {categoryTabs.map((tab) => (
            <Link
              key={tab.key}
              href={buildHref(tab.key, unreadOnly)}
              className={
                activeCategory === tab.key
                  ? "rounded-full bg-accent px-3 py-1.5 text-xs font-semibold text-accent-foreground"
                  : "rounded-full border border-border bg-surface px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
              }
            >
              {tab.label}
            </Link>
          ))}
        </div>
        <Link
          href={buildHref(activeCategory, !unreadOnly)}
          className={
            unreadOnly
              ? "rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
              : "rounded-full border border-border bg-surface px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
          }
        >
          Não lidas ({unreadCount})
        </Link>
      </div>

      {hidden && (
        <p className="mb-4 rounded-xl border border-border bg-surface px-4 py-2.5 text-xs text-muted-foreground">
          Modo de privacidade ativo: as notificações exibem apenas textos
          genéricos sem valores ou descrições financeiras.
        </p>
      )}

      {items.length === 0 ? (
        <AnalysisPanel title="Tudo em dia por aqui">
          <div className="flex items-center gap-3.5">
            <NanceAvatar state={hidden ? "private" : "balanced"} size={44} />
            <AnalysisEmpty>
              Nenhuma notificação neste filtro. Quando a sincronização diária ou
              o {NANCE_IDENTITY.name} identificar eventos relevantes (como
              alterações de assinatura, vencimentos ou limites de orçamento),
              eles aparecerão aqui sem duplicidade.
            </AnalysisEmpty>
          </div>
        </AnalysisPanel>
      ) : (
        <ul className="space-y-3" aria-label="Lista de notificações">
          {items.map((item) => (
            <li
              key={item.id}
              className={
                item.read
                  ? "workspace-panel p-4 sm:p-5"
                  : "workspace-panel border-primary/30 bg-accent/20 p-4 sm:p-5"
              }
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Badge
                      tone={
                        severityTone[
                          item.severity as keyof typeof severityTone
                        ] ?? "neutral"
                      }
                      dot={!item.read}
                    >
                      {notificationCategoryLabels[
                        item.category as NotificationCategory
                      ] ?? item.category}
                    </Badge>
                    {!item.read && (
                      <span className="font-semibold text-primary">Nova</span>
                    )}
                    <time
                      dateTime={item.createdAt}
                      className="text-muted-foreground"
                    >
                      {timestampLabel(new Date(item.createdAt))}
                    </time>
                  </div>
                  <h2 className="text-sm font-semibold text-foreground sm:text-base">
                    {item.title}
                  </h2>
                  <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {item.body}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <AnalysisLink href={item.href}>Abrir</AnalysisLink>
                  {!item.read && (
                    <form action={handleNotificationAction}>
                      <input type="hidden" name="action" value="read" />
                      <input
                        type="hidden"
                        name="notificationId"
                        value={item.id}
                      />
                      <Button
                        type="submit"
                        variant="ghost"
                        size="sm"
                        aria-label="Marcar como lida"
                        title="Marcar como lida"
                      >
                        <Check size={15} aria-hidden="true" />
                      </Button>
                    </form>
                  )}
                  <form action={handleNotificationAction}>
                    <input type="hidden" name="action" value="archive" />
                    <input
                      type="hidden"
                      name="notificationId"
                      value={item.id}
                    />
                    <Button
                      type="submit"
                      variant="ghost"
                      size="sm"
                      aria-label="Arquivar notificação"
                      title="Arquivar"
                    >
                      <Archive size={15} aria-hidden="true" />
                    </Button>
                  </form>
                  <form action={handleNotificationAction}>
                    <input type="hidden" name="action" value="delete" />
                    <input
                      type="hidden"
                      name="notificationId"
                      value={item.id}
                    />
                    <Button
                      type="submit"
                      variant="ghost"
                      size="sm"
                      aria-label="Excluir notificação"
                      title="Excluir"
                      className="text-muted-foreground hover:text-negative"
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </Button>
                  </form>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-6 flex items-center gap-2 text-xs text-muted-foreground">
        <Bell size={14} aria-hidden="true" />
        Insights contextuais continuam na central de{" "}
        <Link href="/app/insights" className="text-primary hover:underline">
          Inteligência financeira
        </Link>
        ; notificações registram acontecimentos relevantes sem repetir o mesmo
        alerta todos os dias.
      </p>
    </>
  );
}
