"use client";

import { Landmark } from "lucide-react";
import { useState } from "react";
import { normalizedEvidence } from "@/domain/finance/category-catalog.mts";
import { cn } from "@/lib/utils";

type BrandStyle = {
  match: RegExp;
  label: string;
  monogram: string;
  /** Official Pluggy connector ID for live SVG logo (`cdn.pluggy.ai`), avoiding committing copyrighted third-party SVGs to the public repo. */
  pluggyConnectorId?: number;
  bg: string;
  fg: string;
  ring: string;
};

const knownBrands: readonly BrandStyle[] = [
  {
    match: /\bitau\b/,
    label: "Itaú",
    monogram: "It",
    pluggyConnectorId: 201,
    bg: "bg-[#EC7000]",
    fg: "text-white",
    ring: "ring-[#EC7000]/25",
  },
  {
    match: /\bnubank\b|\bnu pagamentos\b|\bnu financeira\b/,
    label: "Nubank",
    monogram: "Nu",
    pluggyConnectorId: 212,
    bg: "bg-[#820AD1]",
    fg: "text-white",
    ring: "ring-[#820AD1]/25",
  },
  {
    match: /\bbradesco\b/,
    label: "Bradesco",
    monogram: "Br",
    pluggyConnectorId: 205,
    bg: "bg-[#CC092F]",
    fg: "text-white",
    ring: "ring-[#CC092F]/25",
  },
  {
    match: /\bsantander\b/,
    label: "Santander",
    monogram: "Sa",
    pluggyConnectorId: 208,
    bg: "bg-[#EC0000]",
    fg: "text-white",
    ring: "ring-[#EC0000]/25",
  },
  {
    match: /\bbanco do brasil\b|\bbb\b/,
    label: "Banco do Brasil",
    monogram: "BB",
    pluggyConnectorId: 211,
    bg: "bg-[#F7D117]",
    fg: "text-[#003DA5]",
    ring: "ring-[#003DA5]/20",
  },
  {
    match: /\bcaixa\b/,
    label: "Caixa",
    monogram: "CX",
    pluggyConnectorId: 209,
    bg: "bg-[#005CA9]",
    fg: "text-white",
    ring: "ring-[#005CA9]/25",
  },
  {
    match: /\binter\b/,
    label: "Inter",
    monogram: "In",
    pluggyConnectorId: 214,
    bg: "bg-[#FF7A00]",
    fg: "text-white",
    ring: "ring-[#FF7A00]/25",
  },
  {
    match: /\bbtg\b/,
    label: "BTG Pactual",
    monogram: "BT",
    pluggyConnectorId: 215,
    bg: "bg-[#001E62]",
    fg: "text-white",
    ring: "ring-[#001E62]/25",
  },
  {
    match: /\bxp\b/,
    label: "XP",
    monogram: "XP",
    pluggyConnectorId: 216,
    bg: "bg-[#111111]",
    fg: "text-[#F7B500]",
    ring: "ring-foreground/20",
  },
  {
    match: /\bc6\b/,
    label: "C6 Bank",
    monogram: "C6",
    pluggyConnectorId: 217,
    bg: "bg-[#1A1A1A]",
    fg: "text-white",
    ring: "ring-foreground/20",
  },
  {
    match: /\bmercado pago\b/,
    label: "Mercado Pago",
    monogram: "MP",
    pluggyConnectorId: 218,
    bg: "bg-[#009EE3]",
    fg: "text-white",
    ring: "ring-[#009EE3]/25",
  },
  {
    match: /\bpicpay\b/,
    label: "PicPay",
    monogram: "PP",
    pluggyConnectorId: 220,
    bg: "bg-[#21C25E]",
    fg: "text-white",
    ring: "ring-[#21C25E]/25",
  },
  {
    match: /\bsicredi\b/,
    label: "Sicredi",
    monogram: "Si",
    bg: "bg-[#3FA110]",
    fg: "text-white",
    ring: "ring-[#3FA110]/25",
  },
  {
    match: /\bsicoob\b/,
    label: "Sicoob",
    monogram: "Sc",
    bg: "bg-[#003641]",
    fg: "text-[#7DB61C]",
    ring: "ring-[#003641]/25",
  },
  {
    match: /\bsafra\b/,
    label: "Safra",
    monogram: "Sf",
    bg: "bg-[#1C2A48]",
    fg: "text-[#D4AF37]",
    ring: "ring-[#1C2A48]/25",
  },
];

export function resolveInstitutionBrand(name: string | null | undefined) {
  const normalized = normalizedEvidence(name);
  if (
    !normalized ||
    normalized === "instituicao nao confirmada" ||
    normalized === "instituicao nao informada"
  ) {
    return null;
  }
  return knownBrands.find((brand) => brand.match.test(normalized)) ?? null;
}

export function officialPluggyLogoUrl(
  brand: ReturnType<typeof resolveInstitutionBrand>,
): string | null {
  if (!brand?.pluggyConnectorId) return null;
  return `https://cdn.pluggy.ai/assets/connector-icons/${brand.pluggyConnectorId}.svg`;
}

function fallbackInitials(name: string | null | undefined) {
  const cleaned = name?.trim();
  if (
    !cleaned ||
    cleaned === "Instituição não confirmada" ||
    cleaned === "Instituição não informada"
  ) {
    return null;
  }
  const words = cleaned
    .replace(/·.*/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^(de|da|do|dos|das|banco)$/i.test(w));
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

const sizes = {
  xs: "size-6 text-[0.65rem] rounded-md",
  sm: "size-7 text-[0.7rem] rounded-lg",
  md: "size-9 text-xs rounded-xl",
  lg: "size-11 text-sm rounded-xl",
} as const;

/**
 * Displays the official Pluggy connector SVG logo for recognized institutions
 * (e.g. Itaú, Nubank) without redistributing third-party assets in the public
 * GitHub repository, with seamless fallback to a brand monogram or Landmark icon.
 */
export function InstitutionBadge({
  name,
  size = "md",
  className,
}: {
  name: string | null | undefined;
  size?: keyof typeof sizes;
  className?: string;
}) {
  const brand = resolveInstitutionBrand(name);
  const logoUrl = officialPluggyLogoUrl(brand);
  const [logoFailed, setLogoFailed] = useState(false);
  const initials = brand ? brand.monogram : fallbackInitials(name);

  if (brand && logoUrl && !logoFailed) {
    return (
      <span
        aria-hidden="true"
        title={brand.label}
        className={cn(
          "inline-flex shrink-0 items-center justify-center overflow-hidden bg-white p-1 ring-1 ring-border/70 ring-inset select-none dark:bg-white/95",
          sizes[size],
          className,
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logoUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setLogoFailed(true)}
          className="size-full object-contain"
        />
      </span>
    );
  }

  if (brand) {
    return (
      <span
        aria-hidden="true"
        title={brand.label}
        className={cn(
          "inline-flex shrink-0 items-center justify-center overflow-hidden font-bold tracking-tight select-none ring-1 ring-inset",
          sizes[size],
          brand.bg,
          brand.fg,
          brand.ring,
          className,
        )}
      >
        {brand.monogram}
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center bg-secondary font-semibold tracking-tight text-foreground ring-1 ring-border ring-inset select-none",
        sizes[size],
        className,
      )}
    >
      {initials ?? (
        <Landmark
          size={size === "xs" ? 13 : size === "sm" ? 14 : 16}
          strokeWidth={1.8}
        />
      )}
    </span>
  );
}
