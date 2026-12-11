import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

describe("diagnóstico local do Meu Pluggy", () => {
  it("resume as amostras sintéticas e mantém indisponibilidade distinta de zero", () => {
    const result = spawnSync(
      process.execPath,
      [
        "scripts/pluggy-check.mts",
        "--fixtures",
        "--from",
        "2025-02-01",
        "--to",
        "2025-02-28",
      ],
      {
        encoding: "utf8",
        env: { ...process.env, PLUGGY_CLIENT_SECRET: "segredo-ambiente" },
      },
    );
    expect(result.status).toBe(0);
    expect(result.stderr).toContain('"status":403');
    expect(result.stdout + result.stderr).not.toMatch(
      /segredo-ambiente|fixture-secret|fixture-temporary-key|00000000-0000|CPF-SINTETICO|DESCRICAO-SINTETICA|ESTABELECIMENTO-SINTETICO|9999|Titular Teste|98765\.43|campoDinamicoPrivado/,
    );
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      mode: "fixtures",
      authentication: "ok",
      configuredConnections: 3,
    });
    expect(report.connections[0]).toMatchObject({
      consent: "not-expired",
      accounts: { count: 3, types: { BANK: 2, CREDIT: 1 } },
      transactions: {
        count: 7,
        dates: { from: "2025-02-03", to: "2025-02-20" },
      },
      cards: { count: 1, bills: { count: 1 } },
      investments: {
        count: 1,
        types: { FIXED_INCOME: 1 },
        transactions: { count: 2 },
      },
    });
    expect(report.connections[0].transactions.card.fields).toMatchObject({
      "creditCardMetadata.billForecastDate": ["absent", "string"],
      "merchant.name": ["absent", "string"],
      createdAt: ["absent", "string"],
      updatedAt: ["absent", "string"],
      providerCode: ["absent", "null"],
    });

    expect(report.connections[0].transactions.bank.signs).toMatchObject({
      positive: 2,
      negative: 2,
      inconsistentWithType: 0,
    });
    expect(report.connections[0].transactions.card.signs).toMatchObject({
      positive: 1,
      negative: 2,
      inconsistentWithType: 0,
    });
    expect(report.connections[0].transactions.fields["paymentData"]).toEqual([
      "absent",
      "null",
      "object",
    ]);
    expect(
      report.connections[0].transactions.fields["operationType"],
    ).toContain("absent");
    expect(report.connections[1]).toMatchObject({
      consent: "expired",
      accounts: { state: "skipped" },
    });
    expect(report.connections[2]).toMatchObject({
      accounts: { count: 0, state: "empty" },
      investments: { state: "unavailable" },
    });
  });

  it("limita consultas e indica quando a amostra foi truncada", () => {
    const result = spawnSync(
      process.execPath,
      [
        "scripts/pluggy-check.mts",
        "--fixtures",
        "--pages",
        "1",
        "--entities",
        "1",
      ],
      { encoding: "utf8" },
    );
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report.connections[0]).toMatchObject({
      transactions: {
        count: 4,
        bank: { state: "partial" },
        card: { state: "partial" },
      },
      investments: { transactions: { count: 1, state: "partial" } },
    });
  });

  it("rejeita datas inválidas com uma mensagem que omite a entrada", () => {
    const result = spawnSync(
      process.execPath,
      [
        "scripts/pluggy-check.mts",
        "--fixtures",
        "--from",
        "dado-sensivel-invalido",
      ],
      { encoding: "utf8" },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("--from");
    expect(result.stderr).not.toContain("dado-sensivel-invalido");
  });
});
