import { expect, it } from "vitest";
import {
  observedCatalogSeries,
  observedPositionSeries,
} from "@/domain/finance/asset-observations.mts";
import { movementDate } from "@/domain/finance/values.mts";

const date = (day: number) => movementDate(`2026-04-0${day}`);

it("preserva a série bancária quando falta o catálogo de investimentos do mesmo dia", () => {
  const rows = [
    {
      observedOn: date(1),
      connectionId: "first",
      step: "ACCOUNTS",
      cohort: "same",
      value: "1.25",
    },
    {
      observedOn: date(1),
      connectionId: "second",
      step: "ACCOUNTS",
      cohort: "current",
      value: "0.50",
    },
    {
      observedOn: date(2),
      connectionId: "first",
      step: "ACCOUNTS",
      cohort: "same",
      value: "-0.01",
    },
    {
      observedOn: date(2),
      connectionId: "second",
      step: "ACCOUNTS",
      cohort: "current",
      value: null,
    },
  ];
  expect(observedCatalogSeries(rows, ["first", "second"], "ACCOUNTS")).toEqual({
    points: [{ day: "2026-04-01", value: "1.75" }],
    catalogDays: 2,
  });
  expect(observedCatalogSeries(rows, ["first"], "ACCOUNTS").points).toEqual([
    { day: "2026-04-01", value: "1.25" },
    { day: "2026-04-02", value: "-0.01" },
  ]);
  expect(observedCatalogSeries(rows, ["first"], "INVESTMENTS").points).toEqual(
    [],
  );
  expect(
    observedCatalogSeries(
      [
        ...rows,
        {
          observedOn: date(3),
          connectionId: "first",
          step: "ACCOUNTS",
          cohort: "changed",
          value: "10",
        },
      ],
      ["first"],
      "ACCOUNTS",
    ).points,
  ).toEqual([{ day: "2026-04-03", value: "10" }]);
});

it("mostra o primeiro saldo registrado do ativo sem juntar moedas ou posições futuras", () => {
  const valid = {
    observedOn: date(1),
    balance: "5.02",
    currency: "USD",
    positionDate: date(1),
  };
  const rows = [
    valid,
    { ...valid, currency: "BRL", observedOn: date(2) },
    { ...valid, positionDate: date(4), observedOn: date(3) },
    { ...valid, observedOn: date(4), balance: null },
  ];
  expect(observedPositionSeries(rows, "USD")).toEqual([
    { day: "2026-04-01", value: "5.02" },
  ]);
  expect(observedPositionSeries(rows, null)).toEqual([]);
});
