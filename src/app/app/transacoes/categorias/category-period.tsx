import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Field,
  fieldStyle,
  textLink,
} from "@/components/workspace/financial-ui";
import type { CategoryPeriod } from "@/domain/finance/category-analysis.mts";
import { isoDay } from "@/domain/finance/values.mts";

export function categoryPeriodQuery(period: CategoryPeriod) {
  return new URLSearchParams({
    inicio: isoDay(period.from),
    fim: isoDay(period.to),
  }).toString();
}

export function CategoryPeriodFilter({
  path,
  period,
}: {
  path: string;
  period: CategoryPeriod | null;
}) {
  return (
    <form action={path} className="mb-5 flex flex-wrap items-end gap-3">
      <div className="grid min-w-0 grow grid-cols-2 gap-3 sm:grow-0">
        <Field label="De">
          <input
            type="date"
            required
            name="inicio"
            defaultValue={period ? isoDay(period.from) : undefined}
            className={fieldStyle}
          />
        </Field>
        <Field label="Até">
          <input
            type="date"
            required
            name="fim"
            defaultValue={period ? isoDay(period.to) : undefined}
            className={fieldStyle}
          />
        </Field>
      </div>
      <Button
        type="submit"
        className="min-h-11 bg-primary text-primary-foreground hover:brightness-90"
      >
        Aplicar período
      </Button>
      <Link href={path} className={textLink}>
        Mês atual
      </Link>
    </form>
  );
}
