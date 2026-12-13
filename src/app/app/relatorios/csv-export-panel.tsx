"use client";

import { Download, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

const sections = [
  {
    key: "monthly",
    label: "Resumo mensal",
    columns:
      "mes, receitas_brl, despesas_brl, saldo_mensal_brl, taxa_poupanca_pct",
  },
  {
    key: "categories",
    label: "Despesas por categoria",
    columns: "categoria, despesa_brl, participacao_pct, lancamentos",
  },
  {
    key: "budgets",
    label: "Execução de orçamentos",
    columns:
      "mes, categoria, limite_brl, gasto_total_brl, gasto_confirmado_brl, gasto_provisorio_brl, restante_brl, utilizado_pct, projecao_brl, situacao",
  },
  {
    key: "goals",
    label: "Progresso das metas",
    columns:
      "meta, tipo, situacao, objetivo_brl, acumulado_brl, restante_brl, progresso_pct, prazo, aporte_mensal_sugerido_brl, recurso_vinculado",
  },
] as const;

export function CsvExportPanel({
  hidden,
  periodo,
  inicio,
  fim,
  instituicao,
}: {
  hidden: boolean;
  periodo: string;
  inicio?: string;
  fim?: string;
  instituicao: string | null;
}) {
  const [section, setSection] =
    useState<(typeof sections)[number]["key"]>("monthly");
  const [confirmHidden, setConfirmHidden] = useState(false);

  const selectedMeta = sections.find((s) => s.key === section) ?? sections[0];
  const params = new URLSearchParams({ secao: section, periodo });
  if (inicio && fim) {
    params.set("inicio", inicio);
    params.set("fim", fim);
  }
  if (instituicao) params.set("instituicao", instituicao);
  if (hidden && confirmHidden) params.set("confirmHidden", "1");

  const href = `/api/private/reports/csv?${params.toString()}`;
  const blocked = hidden && !confirmHidden;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {sections.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setSection(item.key)}
            aria-pressed={section === item.key}
            className={
              section === item.key
                ? "min-h-10 rounded-control border border-primary/40 bg-accent px-3.5 text-sm font-semibold text-accent-foreground"
                : "min-h-10 rounded-control border border-border bg-background px-3.5 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
            }
          >
            {item.label}
          </button>
        ))}
      </div>

      <p className="rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
        <strong className="font-semibold text-foreground">
          Colunas exportadas (UTF-8 com proteção contra CSV injection):
        </strong>{" "}
        <code className="font-mono text-[0.72rem] text-foreground">
          {selectedMeta.columns}
        </code>
      </p>

      {hidden && (
        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-warning/35 bg-warning/10 p-3 text-xs leading-relaxed text-foreground">
          <input
            type="checkbox"
            checked={confirmHidden}
            onChange={(event) => setConfirmHidden(event.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          <span className="flex items-start gap-2">
            <ShieldAlert
              size={15}
              className="mt-0.5 shrink-0 text-warning"
              aria-hidden="true"
            />
            <span>
              A ocultação de valores está ativa. Confirmo explicitamente que
              desejo exportar os valores financeiros reais do recorte
              selecionado em CSV.
            </span>
          </span>
        </label>
      )}

      <div>
        {blocked ? (
          <Button type="button" variant="secondary" disabled className="gap-2">
            <Download size={16} aria-hidden="true" />
            Exportar CSV ({selectedMeta.label})
          </Button>
        ) : (
          <a
            href={href}
            download
            className="inline-flex min-h-11 items-center gap-2 rounded-control bg-primary px-4 text-sm font-semibold text-primary-foreground touch-manipulation hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <Download size={16} aria-hidden="true" />
            Exportar CSV ({selectedMeta.label})
          </a>
        )}
      </div>
    </div>
  );
}
