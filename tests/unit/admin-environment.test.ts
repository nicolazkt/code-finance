import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { adminEnvironment } from "../../scripts/admin-environment.mts";
import { assertReal, databaseConfig } from "../../src/config/database.mts";

it("exige seleção explícita do perfil pessoal e recusa Preview", () => {
  const inherited = { CODEFINANCE_DB_ENV: "personal" };
  expect(() => adminEnvironment([], { personal: true }, inherited)).toThrow(
    "explicit-personal-environment-required",
  );
  expect(() =>
    adminEnvironment(["--env-file", ".env.local"], {}, inherited),
  ).toThrow("invalid-personal-env-file");
  expect(() =>
    adminEnvironment(
      ["--use-process-env"],
      {},
      { ...inherited, VERCEL_ENV: "preview" },
    ),
  ).toThrow("wrong-owner-environment");
});

it("usa somente o arquivo selecionado, sem fallback para banco ou permissão herdados", () => {
  const directory = mkdtempSync(join(tmpdir(), "codefinance-env-"));
  try {
    const filename = join(directory, ".env.personal.test");
    writeFileSync(filename, "CODEFINANCE_DB_ENV=personal\n");
    const selected = adminEnvironment(
      ["--env-file", filename],
      { personal: true },
      {
        CODEFINANCE_DB_ENV: "development",
        DATABASE_URL: "postgresql://test@localhost/codefinance",
        CODEFINANCE_ALLOW_REAL_SYNC: "true",
      },
    );
    expect(() => databaseConfig(selected)).toThrow("db-url-required");
    expect(() =>
      assertReal("personal", selected.CODEFINANCE_ALLOW_REAL_SYNC),
    ).toThrow("real-sync-disabled");
    expect(() =>
      adminEnvironment(["--env-file", filename], {}, { VERCEL_ENV: "preview" }),
    ).toThrow("wrong-owner-environment");
  } finally {
    rmSync(directory, { recursive: true });
  }
});
