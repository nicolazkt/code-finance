import { cn } from "@/lib/utils";

/**
 * Símbolo oficial aprovado do Code Finance.
 * A geometria do path não deve ser alterada.
 */
export const CODE_FINANCE_SYMBOL_PATH =
  "M215.72 65 A108 108 0 1 0 231.46 97 H136 V117 H192 V147 H136 V199 H100 V65 Z";

export function CodeFinanceSymbol({
  size = 28,
  tone = "brand",
  className,
}: {
  size?: number;
  tone?: "brand" | "current" | "light";
  className?: string;
}) {
  const fill =
    tone === "brand"
      ? "#0048F5"
      : tone === "light"
        ? "#F4F4F0"
        : "currentColor";

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      width={size}
      height={size}
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <path d={CODE_FINANCE_SYMBOL_PATH} fill={fill} />
    </svg>
  );
}

export function CodeFinanceWordmark({
  symbolSize = 28,
  tone = "brand",
  compact = false,
  className,
}: {
  symbolSize?: number;
  tone?: "brand" | "light";
  compact?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2.5 whitespace-nowrap select-none",
        className,
      )}
    >
      <CodeFinanceSymbol
        size={symbolSize}
        tone={tone === "light" ? "light" : "brand"}
      />
      {!compact && (
        <span
          className={cn(
            "text-[1.02rem] leading-none font-semibold tracking-[-0.035em]",
            tone === "light" ? "text-white" : "text-foreground",
          )}
        >
          Code Finance
        </span>
      )}
    </span>
  );
}
