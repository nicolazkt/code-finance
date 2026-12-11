import "server-only";

import { cache } from "react";
import {
  defaultWidgets,
  defaultIndicators,
  densitySchema,
  insightDisplaySchema,
  indicatorSchema,
  periodSchema,
  themeSchema,
  widgetSchema,
} from "@/lib/experience";
import { financialRead, requireFinancialAccess } from "@/server/auth/access";

export const readExperiencePreferences = cache(async (ownerId: string) => {
  const { db, id } = await requireFinancialAccess();
  if (id !== ownerId) throw new Error("workspace-preferences-unavailable");
  const owner = await financialRead(
    db.user.findUniqueOrThrow({
      where: { id },
      select: {
        experiencePreference: {
          select: {
            hidden: true,
            collapsed: true,
            theme: true,
            period: true,
            density: true,
            insightDisplay: true,
            healthTarget: true,
            healthCommitmentDate: true,
            widgets: true,
            indicators: true,
          },
        },
        dismissedInsights: { select: { key: true } },
      },
    }),
  );
  const stored = owner.experiencePreference;
  const parsedWidgets = widgetSchema.array().safeParse(stored?.widgets);
  const parsedIndicators = indicatorSchema
    .array()
    .safeParse(stored?.indicators);
  return {
    hidden: stored?.hidden ?? false,
    collapsed: stored?.collapsed ?? false,
    theme: themeSchema.catch("system").parse(stored?.theme),
    period: periodSchema.catch("month").parse(stored?.period),
    density: densitySchema.catch("comfortable").parse(stored?.density),
    insightDisplay: insightDisplaySchema
      .catch("all")
      .parse(stored?.insightDisplay),
    healthTarget: stored?.healthTarget ?? 3,
    healthCommitmentDate: stored?.healthCommitmentDate ?? null,
    widgets: parsedWidgets.success
      ? [...new Set(parsedWidgets.data)]
      : defaultWidgets,
    indicators: parsedIndicators.success
      ? [...new Set(parsedIndicators.data)]
      : defaultIndicators,
    dismissedInsights: owner.dismissedInsights.map(({ key }) => key),
  };
});
