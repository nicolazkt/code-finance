import { Bell } from "lucide-react";
import Link from "next/link";

export function NotificationBell({ unreadCount }: { unreadCount: number }) {
  const badgeText = unreadCount > 9 ? "9+" : String(unreadCount);
  const label =
    unreadCount > 0
      ? `Central de notificações (${unreadCount} não ${unreadCount === 1 ? "lida" : "lidas"})`
      : "Central de notificações";

  return (
    <Link
      href="/app/notificacoes"
      aria-label={label}
      title={label}
      className="relative inline-flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground touch-manipulation hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-[background-color,color,transform] motion-safe:duration-[var(--duration-instant)] motion-safe:ease-press motion-safe:active:scale-[0.95] sm:size-11"
    >
      <Bell size={17} strokeWidth={1.85} aria-hidden="true" />
      {unreadCount > 0 && (
        <span
          aria-hidden="true"
          className="absolute top-1.5 right-1.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[0.625rem] leading-4 font-semibold text-primary-foreground tabular-nums"
        >
          {badgeText}
        </span>
      )}
    </Link>
  );
}
