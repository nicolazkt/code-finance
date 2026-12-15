export type NanceRichCardTone = "neutral" | "positive" | "warning" | "negative";

export type NanceRichCardMetric = {
  label: string;
  value: string;
  tone?: NanceRichCardTone;
};

export type NanceRichCardRow = {
  label: string;
  detail?: string;
  value: string;
  badge?: string;
  tone?: NanceRichCardTone;
  /** Optional 0-100 progress bar width (omitted when valuesHidden === true). */
  barPercent?: number | null;
};

export type NanceRichCard = {
  kind:
    | "period_summary"
    | "categories_breakdown"
    | "bills_summary"
    | "subscriptions_summary"
    | "simulation_result"
    | "goals_progress"
    | "health_summary";
  title: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: NanceRichCardTone;
  metrics?: NanceRichCardMetric[];
  rows?: NanceRichCardRow[];
  footnote?: string;
};
