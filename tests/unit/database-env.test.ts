import { expect, it } from "vitest";
import {
  assertReal,
  assertSynthetic,
  databaseConfig,
} from "@/config/database.mts";

it("exige confirmação do host remoto e deriva a conexão Neon direta pelo mesmo endpoint", () => {
  const development = {
    CODEFINANCE_DB_ENV: "development",
    DATABASE_URL:
      "postgresql://dev:synthetic@ep-example-unit-pooler.aws.neon.tech/codefinance?sslmode=require",
  };
  expect(() => databaseConfig(development)).toThrow("db-host-mismatch");
  const config = databaseConfig({
    ...development,
    CODEFINANCE_DB_HOST: "ep-example-unit.aws.neon.tech",
  });
  expect(new URL(config.url).hostname).toBe(
    "ep-example-unit-pooler.aws.neon.tech",
  );
  expect(new URL(config.url).searchParams.get("sslmode")).toBe("verify-full");
  expect(new URL(config.directUrl).hostname).toBe(
    "ep-example-unit.aws.neon.tech",
  );
});

it("rejeita conexão de testes externa e uma URL de migration diferente", () => {
  expect(() =>
    databaseConfig({
      CODEFINANCE_DB_ENV: "test",
      CODEFINANCE_TEST_DATABASE_URL:
        "postgresql://test@ep-example.aws.neon.tech/codefinance_test",
    }),
  ).toThrow("isolated-test-db-required");
  expect(() =>
    databaseConfig({
      CODEFINANCE_DB_ENV: "development",
      DATABASE_URL: "postgresql://user@localhost/local",
      DIRECT_URL: "postgresql://user@localhost/another",
    }),
  ).toThrow("migration-target-mismatch");
});

it("bloqueia seed pessoal e importação real fora de um ambiente pessoal habilitado", () => {
  expect(() => assertSynthetic("personal")).toThrow("synthetic-data-forbidden");
  expect(() => assertReal("development", "true")).toThrow("real-sync-disabled");
  expect(() => assertReal("personal", undefined)).toThrow("real-sync-disabled");
});
