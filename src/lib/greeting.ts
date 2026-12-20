export type GreetingPrefix =
  "Boa madrugada" | "Bom dia" | "Boa tarde" | "Boa noite";

/**
 * Resolves the Portuguese greeting prefix for a local 24h hour (0–23).
 * - 00:00–05:59 -> Boa madrugada
 * - 06:00–11:59 -> Bom dia
 * - 12:00–17:59 -> Boa tarde
 * - 18:00–23:59 -> Boa noite
 */
export function resolveGreetingPrefix(hour: number): GreetingPrefix {
  const normalized = ((Math.floor(hour) % 24) + 24) % 24;
  if (normalized < 6) return "Boa madrugada";
  if (normalized < 12) return "Bom dia";
  if (normalized < 18) return "Boa tarde";
  return "Boa noite";
}

export function normalizeDisplayName(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const withoutControls = [...raw]
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code < 32 || code === 127 ? " " : ch;
    })
    .join("");
  const cleaned = withoutControls.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  return cleaned.slice(0, 60);
}

/**
 * Formats a personalized greeting using the local hour and optional account display name.
 * Falls back cleanly to a generic greeting when no display name is configured.
 */
export function formatDynamicGreeting(
  hour: number,
  displayName: string | null | undefined,
): string {
  const prefix = resolveGreetingPrefix(hour);
  const name = normalizeDisplayName(displayName);
  if (!name) return `${prefix}!`;
  const shortName = name.length <= 24 ? name : (name.split(" ")[0] ?? name);
  return `${prefix}, ${shortName}!`;
}

/**
 * Derives 2-letter avatar initials from displayName when available,
 * falling back to email initials.
 */
export function profileInitials(
  displayName: string | null | undefined,
  email?: string | null,
): string {
  const name = normalizeDisplayName(displayName);
  if (name) {
    const parts = name.split(" ").filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }
  const local = ((email ?? "").split("@")[0] ?? "").replace(
    /[^a-zA-Z0-9._-]/g,
    "",
  );
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  }
  return (local.slice(0, 2) || "CF").toUpperCase();
}
