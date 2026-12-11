import { expect, it } from "vitest";
import { estimateNetWealth } from "@/domain/finance/wealth.mts";
import {
  catalogObservation,
  observedAssetSeries,
} from "@/domain/finance/asset-observations.mts";
import { movementDate } from "@/domain/finance/values.mts";

const day = movementDate("2026-04-05");
const later = movementDate("2026-04-06");
const account = {
  connectionId: "connection",
  currency: "BRL",
  amount: "0.3",
  date: day,
  treatment: "EXCLUDES" as const,
};
const position = {
  connectionId: "connection",
  currency: "BRL",
  amount: "0.2",
  date: later,
};

it("soma posições separadas e desconta apenas passivos comparáveis explicitamente conhecidos", () => {
  const result = estimateNetWealth(
    [account],
    [position],
    [
      { currency: "BRL", amount: "0.1" },
      { currency: "BRL", amount: "-2" },
      { currency: "USD", amount: "4" },
      { currency: "BRL", amount: null },
    ],
  );
  expect(result).toMatchObject({
    value: "0.4",
    dateFrom: day,
    dateTo: later,
    obligations: { value: "0.1", known: 1, omitted: 3 },
    ambiguousConnections: 0,
  });
});

it("conta uma vez as posições comprovadamente incorporadas no saldo daquela conexão", () => {
  const result = estimateNetWealth(
    [{ ...account, treatment: "INCLUDES" }],
    [position, { ...position, connectionId: "outra", amount: "0.4" }],
    [],
  );
  expect(result.value).toBe("0.7");
  expect(result.foldedPositions).toBe(1);
});

it("mantém a estimativa indisponível com sobreposição desconhecida ou múltiplas contas ambíguas", () => {
  expect(
    estimateNetWealth([{ ...account, treatment: null }], [position], []),
  ).toMatchObject({ value: null, ambiguousConnections: 1 });
  expect(
    estimateNetWealth(
      [{ ...account, treatment: "INCLUDES" }, account],
      [position],
      [],
    ),
  ).toMatchObject({ value: null, ambiguousConnections: 1 });
});

it("não certifica um subtotal quando uma posição BRL foi observada em outra página ou data", () => {
  const rows = [
    { id: "observed", currency: "BRL", amount: "10" },
    { id: "missing", currency: "BRL", amount: null },
    { id: "foreign", currency: "USD", amount: null },
  ];
  expect(catalogObservation(rows)).toEqual({
    members: ["missing:BRL", "observed:BRL"],
    value: null,
  });
  expect(catalogObservation([rows[2]])).toEqual({ members: [], value: "0" });
});

it("só compara datas com as duas séries completas e o mesmo conjunto atual de entidades", () => {
  const row = (
    observedOn: Date,
    connectionId: string,
    step: "ACCOUNTS" | "INVESTMENTS",
    cohort: string,
    value: string | null,
  ) => ({ observedOn, connectionId, step, cohort, value });
  const d = (value: number) => movementDate(`2026-04-0${value}`);
  const rows = [
    row(d(1), "one", "ACCOUNTS", "old account", "100"),
    row(d(1), "one", "INVESTMENTS", "fund", "20"),
    row(d(1), "two", "ACCOUNTS", "current account 2", "30"),
    row(d(1), "two", "INVESTMENTS", "empty", "0"),
    row(d(2), "one", "ACCOUNTS", "current account", "200"),
    row(d(2), "one", "INVESTMENTS", "fund", "40"),
    row(d(2), "two", "ACCOUNTS", "current account 2", "30"),
    row(d(2), "two", "INVESTMENTS", "empty", "0"),
    row(d(3), "one", "ACCOUNTS", "current account", "300"),
    row(d(3), "one", "INVESTMENTS", "fund", "60"),
    row(d(3), "two", "ACCOUNTS", "current account 2", null),
    row(d(4), "one", "ACCOUNTS", "current account", "400"),
  ];
  expect(observedAssetSeries(rows, ["one", "two"])).toEqual([
    { day: "2026-04-02", bank: "230", investments: "40" },
  ]);
});
