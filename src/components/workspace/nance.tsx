import type { financialHealth } from "@/domain/finance/experience-health.mts";
import {
  HealthCharacter,
  healthStateMeta,
  resolveHealthCharacterState,
  type HealthCharacterState,
} from "./health-character";

export type HealthResult = ReturnType<typeof financialHealth>;

/**
 * Centralized identity for Nance (derived from Finance), Code Finance's
 * deterministic financial intelligence companion and future AI assistant voice.
 *
 * Personality principles:
 * - Natural, friendly, concise, and professional — never childish or gamified.
 * - Grounded strictly in verified server-side calculations and evidence.
 * - Respects privacy completely: neutral expression and copy when values are hidden.
 */
export const NANCE_IDENTITY = {
  name: "Nance",
  role: "Inteligência financeira",
  tagline: "Leitura clara e determinística das suas finanças",
} as const;

export type NanceState = HealthCharacterState;
export const resolveNanceState = resolveHealthCharacterState;
export const nanceStateMeta = healthStateMeta;
export const NanceAvatar = HealthCharacter;

export function nanceHealthVoice(
  health: HealthResult | null,
  hidden: boolean,
  availableCount: number,
): string {
  if (hidden) {
    return "Os valores estão ocultos. Nance mantém uma expressão neutra enquanto a privacidade estiver ativa.";
  }
  if (!health) {
    return "Não foi possível carregar os dados financeiros agora. Tente atualizar em instantes.";
  }
  if (health.score === null) {
    if (health.comparableMonths < 2) {
      return `Nance já acompanha ${health.comparableMonths} de 2 meses fechados necessários para liberar a avaliação automática.`;
    }
    return availableCount > 0
      ? `Nance já calcula ${availableCount} de ${health.metrics.length} indicadores. Assim que a cobertura econômica atingir 70%, a nota estimada aparecerá aqui.`
      : "Nance está reunindo o histórico das suas contas para liberar sua avaliação financeira.";
  }
  if (health.assessmentState === "estimated") {
    if (
      health.scoreBandCrossesTier &&
      health.rangeMinLabel &&
      health.rangeMaxLabel
    ) {
      return `Avaliação estimada entre ${health.rangeMinLabel.toLowerCase()} e ${health.rangeMaxLabel.toLowerCase()} com ${health.coverage.monetaryPercent}% de cobertura econômica.`;
    }
    return `Avaliação estimada sobre ${health.coverage.availableMetrics} de ${health.coverage.totalMetrics} indicadores com ${health.coverage.monetaryPercent}% de cobertura econômica.`;
  }
  if (health.score >= 85) {
    return "Nance vê boa margem mensal, reserva consistente e compromissos sob controle.";
  }
  if (health.score >= 70) {
    return "Bom equilíbrio entre renda, despesas e reserva, com espaço para avanços pontuais.";
  }
  if (health.score >= 45) {
    return "Estrutura financeira em evolução. Vale acompanhar sua margem mensal e fortalecer a reserva.";
  }
  return "Alguns indicadores merecem atenção próxima. Abra a análise completa para ver onde agir primeiro.";
}
