import { useId } from "react";
import { cn } from "@/lib/utils";

export type HealthCharacterState =
  | "assistant"
  | "private"
  | "learning"
  | "attention"
  | "building"
  | "balanced"
  | "solid";

export function resolveHealthCharacterState(
  score: number | null,
  hidden: boolean,
): HealthCharacterState {
  if (hidden) return "private";
  if (score === null) return "learning";
  if (score < 45) return "attention";
  if (score < 70) return "building";
  if (score < 85) return "balanced";
  return "solid";
}

export const healthStateMeta: Record<
  HealthCharacterState,
  {
    label: string;
    tone: "neutral" | "accent" | "positive" | "warning" | "negative";
    surface: string;
    ring: string;
    face: string;
    accent: string;
    halo: string;
  }
> = {
  assistant: {
    label: "Nance AI",
    tone: "accent",
    surface: "#0048f5",
    ring: "#5c8dff",
    face: "#f8fafc",
    accent: "#dbeafe",
    halo: "#3b82f6",
  },
  private: {
    label: "Privacidade ativa",
    tone: "neutral",
    surface: "#64748b",
    ring: "#94a3b8",
    face: "#f8fafc",
    accent: "#cbd5e1",
    halo: "#94a3b8",
  },
  learning: {
    label: "Conhecendo suas finanças",
    tone: "accent",
    surface: "#1d4ed8",
    ring: "#60a5fa",
    face: "#f8fafc",
    accent: "#bfdbfe",
    halo: "#3b82f6",
  },
  attention: {
    label: "Atenção",
    tone: "warning",
    surface: "#b45309",
    ring: "#f59e0b",
    face: "#fffbeb",
    accent: "#fde68a",
    halo: "#d97706",
  },
  building: {
    label: "Em construção",
    tone: "accent",
    surface: "#0048f5",
    ring: "#6b96ff",
    face: "#f8fafc",
    accent: "#dbeafe",
    halo: "#3b82f6",
  },
  balanced: {
    label: "Equilibrada",
    tone: "positive",
    surface: "#087c66",
    ring: "#34d399",
    face: "#f0fdf9",
    accent: "#a7f3d0",
    halo: "#10b981",
  },
  solid: {
    label: "Sólida",
    tone: "positive",
    surface: "#146844",
    ring: "#4ade80",
    face: "#f0fdf4",
    accent: "#bbf7d0",
    halo: "#22c55e",
  },
};

export function HealthCharacter({
  state,
  size = 64,
  interactive = "idle",
  className,
}: {
  state: HealthCharacterState;
  size?: number;
  interactive?: "idle" | "greet";
  className?: string;
}) {
  const palette = healthStateMeta[state];
  const uid = useId().replace(/:/g, "");
  const gradientId = `health-orb-${state}-${uid}`;
  const greeting = interactive === "greet";

  return (
    <div
      data-health-state={state}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center select-none",
        state !== "private" && state !== "assistant" && "health-char-float",
        className,
      )}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 88 88"
        fill="none"
        className="block size-full"
      >
        <defs>
          <radialGradient
            id={gradientId}
            cx="32%"
            cy="26%"
            r="76%"
            fx="32%"
            fy="26%"
          >
            <stop offset="0%" stopColor={palette.ring} stopOpacity="0.95" />
            <stop offset="68%" stopColor={palette.surface} stopOpacity="1" />
            <stop offset="100%" stopColor={palette.surface} stopOpacity="1" />
          </radialGradient>
        </defs>

        {/* Ambient halo */}
        <circle
          cx="44"
          cy="44"
          r="39"
          fill={palette.halo}
          className={cn(
            state === "private" ? "opacity-15" : "health-char-halo opacity-20",
          )}
        />

        {/* Main minimalist geometric body */}
        <g>
          <rect
            x="13"
            y="13"
            width="62"
            height="62"
            rx="24"
            fill={`url(#${gradientId})`}
            className="motion-safe:transition-[fill] motion-safe:duration-[var(--duration-slow)]"
          />
          {/* Subtle top rim reflection */}
          <rect
            x="14"
            y="14"
            width="60"
            height="60"
            rx="23"
            stroke={palette.face}
            strokeOpacity="0.24"
            strokeWidth="1.5"
          />

          {/* Eyes */}
          <g
            className={cn(
              state === "private" || state === "solid" || state === "assistant"
                ? undefined
                : "health-char-eyes",
              "motion-safe:transition-transform motion-safe:duration-[var(--duration-base)] motion-safe:ease-[var(--ease-standard)]",
            )}
            style={
              greeting ? { transform: "translate(1.2px, -1.2px)" } : undefined
            }
          >
            {state === "assistant" && !greeting && (
              <>
                <rect
                  x="32"
                  y="37"
                  width="5.2"
                  height="6.8"
                  rx="2.6"
                  fill={palette.face}
                />
                <rect
                  x="50.8"
                  y="37"
                  width="5.2"
                  height="6.8"
                  rx="2.6"
                  fill={palette.face}
                />
              </>
            )}

            {state === "assistant" && greeting && (
              <>
                <path
                  d="M30.8 40.2C32.7 37.2 36.5 37.2 38.4 40.2"
                  stroke={palette.face}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                <path
                  d="M49.6 40.2C51.5 37.2 55.3 37.2 57.2 40.2"
                  stroke={palette.face}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </>
            )}

            {state === "private" && !greeting && (
              <>
                <path
                  d="M31 41.5C33 43.2 36 43.2 38 41.5"
                  stroke={palette.face}
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <path
                  d="M50 41.5C52 43.2 55 43.2 57 41.5"
                  stroke={palette.face}
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
              </>
            )}

            {state === "private" && greeting && (
              <>
                <rect
                  x="31.8"
                  y="36.8"
                  width="5.4"
                  height="7"
                  rx="2.7"
                  fill={palette.face}
                />
                <rect
                  x="50.8"
                  y="36.8"
                  width="5.4"
                  height="7"
                  rx="2.7"
                  fill={palette.face}
                />
              </>
            )}

            {state === "learning" && (
              <>
                <circle cx="35.5" cy="39.5" r="3.2" fill={palette.face} />
                <circle cx="53.5" cy="38.2" r="3.6" fill={palette.face} />
                <circle
                  cx="36.5"
                  cy="38.5"
                  r="1"
                  fill={palette.surface}
                  opacity="0.45"
                />
                <circle
                  cx="54.7"
                  cy="37"
                  r="1.1"
                  fill={palette.surface}
                  opacity="0.45"
                />
              </>
            )}

            {state === "attention" && (
              <>
                <path
                  d="M30.5 34.5L37.5 36.2"
                  stroke={palette.accent}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <path
                  d="M57.5 34.5L50.5 36.2"
                  stroke={palette.accent}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <circle cx="34.5" cy="41.5" r="3.1" fill={palette.face} />
                <circle cx="53.5" cy="41.5" r="3.1" fill={palette.face} />
              </>
            )}

            {state === "building" && (
              <>
                <rect
                  x="31.8"
                  y="36.5"
                  width="5.6"
                  height="7.2"
                  rx="2.8"
                  fill={palette.face}
                />
                <rect
                  x="50.6"
                  y="36.5"
                  width="5.6"
                  height="7.2"
                  rx="2.8"
                  fill={palette.face}
                />
              </>
            )}

            {state === "balanced" && (
              <>
                <rect
                  x="31.5"
                  y="36"
                  width="5.8"
                  height="7.6"
                  rx="2.9"
                  fill={palette.face}
                />
                <rect
                  x="50.7"
                  y="36"
                  width="5.8"
                  height="7.6"
                  rx="2.9"
                  fill={palette.face}
                />
              </>
            )}

            {state === "solid" && (
              <>
                <path
                  d="M30.5 40.5C32.4 37.2 36.6 37.2 38.5 40.5"
                  stroke={palette.face}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                <path
                  d="M49.5 40.5C51.4 37.2 55.6 37.2 57.5 40.5"
                  stroke={palette.face}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </>
            )}
          </g>

          {/* Mouth / Expression */}
          {state === "assistant" && (
            <path
              d={
                greeting
                  ? "M35.8 51.6C40 57 48 57 52.2 51.6"
                  : "M38.5 52.8C41.4 55 46.6 55 49.5 52.8"
              }
              stroke={palette.face}
              strokeWidth={greeting ? "2.8" : "2.5"}
              strokeLinecap="round"
              className="motion-safe:transition-all motion-safe:duration-[var(--duration-base)] motion-safe:ease-[var(--ease-standard)]"
            />
          )}

          {state === "private" && (
            <path
              d={
                greeting
                  ? "M36.5 52C40.5 56.2 47.5 56.2 51.5 52"
                  : "M39.5 53.5H48.5"
              }
              stroke={greeting ? palette.face : palette.accent}
              strokeWidth={greeting ? "2.6" : "2.4"}
              strokeLinecap="round"
              className="motion-safe:transition-all motion-safe:duration-[var(--duration-base)] motion-safe:ease-[var(--ease-standard)]"
            />
          )}

          {state === "learning" && (
            <path
              d="M39.5 53.2C42 54.4 46 54.2 48.8 52.6"
              stroke={palette.face}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          )}

          {state === "attention" && (
            <path
              d="M37.5 55.2C40.8 52.2 47.2 52.2 50.5 55.2"
              stroke={palette.face}
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          )}

          {state === "building" && (
            <path
              d="M38 52.8C41.2 55.2 46.8 55.2 50 52.8"
              stroke={palette.face}
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          )}

          {state === "balanced" && (
            <path
              d="M36.5 52C40.4 56.2 47.6 56.2 51.5 52"
              stroke={palette.face}
              strokeWidth="2.7"
              strokeLinecap="round"
            />
          )}

          {state === "solid" && (
            <path
              d="M35.5 51.2C39.8 57 48.2 57 52.5 51.2"
              stroke={palette.face}
              strokeWidth="2.9"
              strokeLinecap="round"
            />
          )}
        </g>
      </svg>
    </div>
  );
}
