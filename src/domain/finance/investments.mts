import { Decimal } from "decimal.js";

const PortfolioDecimal = Decimal.clone({ precision: 48 });

const investmentClasses = new Map([
  ["FIXED_INCOME", "Renda fixa"],
  ["EQUITY", "Renda variável"],
  ["MUTUAL_FUND", "Fundos de investimento"],
  ["SECURITY", "Previdência privada"],
  ["ETF", "ETFs"],
  ["COE", "COE"],
]);

export function investmentClassLabel(type: string) {
  return investmentClasses.get(type) ?? "Classe não mapeada";
}

type CatalogPosition = {
  catalogToken: string | null;
  catalog: { availability: string; catalogToken: string | null } | null;
};

export function investmentCatalogState({
  catalog,
  catalogToken,
}: CatalogPosition) {
  if (!catalog) return "unconfirmed";
  if (catalog.availability !== "AVAILABLE" || !catalog.catalogToken)
    return "incomplete";
  return catalog.catalogToken === catalogToken ? "current" : "previous";
}

type PortfolioPosition = CatalogPosition & {
  institution: string;
  type: string;
  availability: string;
  status: string | null;
  currency: string | null;
  positionDate: Date | null;
  balance: { toString(): string } | string | null;
};

export function isClosedInvestmentStatus(status: string | null | undefined) {
  const normalized = (status ?? "").toUpperCase();
  return normalized === "TOTAL_WITHDRAWAL" || normalized === "CLOSED";
}

/**
 * Canonical inclusion predicate shared by investmentPortfolio and Investments 2.0 analytics.
 */
export function isIncludedPortfolioPosition(
  position: Pick<
    PortfolioPosition,
    | "currency"
    | "balance"
    | "availability"
    | "status"
    | "catalog"
    | "catalogToken"
    | "positionDate"
  >,
  today?: Date,
): boolean {
  const catalog = investmentCatalogState(position);
  if (
    position.currency !== "BRL" ||
    position.balance === null ||
    position.availability !== "AVAILABLE" ||
    position.status === "PENDING" ||
    isClosedInvestmentStatus(position.status) ||
    catalog === "incomplete" ||
    catalog === "previous"
  ) {
    return false;
  }
  if (today && position.positionDate && position.positionDate > today) {
    return false;
  }
  return true;
}

export function investmentPortfolio(positions: readonly PortfolioPosition[]) {
  const institutions = new Map<string, Decimal>();
  const classes = new Map<string, Decimal>();
  let amount = new PortfolioDecimal(0);
  let included = 0;
  let dateFrom: Date | null = null;
  let dateTo: Date | null = null;
  let undated = 0;

  for (const position of positions) {
    if (!isIncludedPortfolioPosition(position)) continue;

    const balance = new PortfolioDecimal(position.balance!.toString());
    amount = amount.plus(balance);
    included++;
    const { positionDate } = position;
    if (positionDate) {
      if (!dateFrom || positionDate < dateFrom) dateFrom = positionDate;
      if (!dateTo || positionDate > dateTo) dateTo = positionDate;
    } else {
      undated++;
    }

    const className = investmentClassLabel(position.type);
    institutions.set(
      position.institution,
      balance.plus(institutions.get(position.institution) ?? 0),
    );
    classes.set(className, balance.plus(classes.get(className) ?? 0));
  }

  function distribution(groups: ReadonlyMap<string, Decimal>) {
    return Array.from(groups, ([name, total]) => ({ name, total }))
      .sort(
        (left, right) =>
          right.total.cmp(left.total) ||
          left.name.localeCompare(right.name, "pt-BR"),
      )
      .map(({ name, total }) => ({ name, total: total.toFixed() }));
  }

  return {
    total: included ? amount.toFixed() : null,
    included,
    dateFrom,
    dateTo,
    undated,
    byInstitution: distribution(institutions),
    byClass: distribution(classes),
  };
}
