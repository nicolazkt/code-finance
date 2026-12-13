import { NextResponse } from "next/server";
import { getFinancialAccess } from "@/server/auth/access";
import { readFinancialReportWorkspace } from "@/server/data/planning.mts";
import { serializeReportCsv } from "@/domain/finance/reports.mts";
import { csvSectionSchema } from "@/validation/planning.mts";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const owner = await getFinancialAccess();
  if (!owner) {
    return NextResponse.json(
      { error: "unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const url = new URL(request.url);
  const sectionParsed = csvSectionSchema.safeParse(
    url.searchParams.get("secao") ?? "monthly",
  );
  if (!sectionParsed.success) {
    return NextResponse.json(
      { error: "invalid-section" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const pref = await owner.db.experiencePreference.findUnique({
    where: { userId: owner.id },
    select: { hidden: true, healthTarget: true },
  });

  const confirmHidden = url.searchParams.get("confirmHidden") === "1";
  if (pref?.hidden && !confirmHidden) {
    return NextResponse.json(
      {
        error: "privacy-hidden",
        message:
          "Os valores estão ocultos. Confirme explicitamente a exportação para baixar o arquivo CSV.",
      },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const data = await readFinancialReportWorkspace(owner.db, owner.id, {
    periodo: url.searchParams.get("periodo") ?? "year",
    inicio: url.searchParams.get("inicio") ?? undefined,
    fim: url.searchParams.get("fim") ?? undefined,
    instituicao: url.searchParams.get("instituicao") ?? undefined,
    healthTarget: pref?.healthTarget ?? 3,
  });

  const csv = serializeReportCsv({
    section: sectionParsed.data,
    report: data.report,
    budget: data.planning.budgets.evaluation,
    budgetsInPeriod: data.periodBudgets,
    goals: data.planning.goals.summary,
    institutionLabel: data.selectedInstitutionLabel ?? "Todas as instituicoes",
  });

  return new NextResponse(csv.content, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${csv.filename}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
