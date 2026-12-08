import process from "node:process";
import { parseArgs } from "node:util";
import { z } from "zod";
import { parsePluggyEnv, PluggyEnvError } from "../src/config/pluggy-env.mts";
import { PluggyClient } from "../src/server/integrations/pluggy/client.mts";
import { diagnosePluggy } from "../src/server/integrations/pluggy/diagnostic.mts";

class UsageError extends Error {}

function args() {
  try {
    return parseArgs({
      options: {
        fixtures: { type: "boolean" },
        from: { type: "string" },
        to: { type: "string" },
        pages: { type: "string" },
        entities: { type: "string" },
        help: { type: "boolean" },
      },
      strict: true,
    }).values;
  } catch {
    throw new UsageError(
      "Argumentos inválidos. Use npm run pluggy:check -- --help.",
    );
  }
}

function validateDay(
  value: string | undefined,
  fallback: string,
  option: string,
) {
  if (value === undefined) return fallback;
  if (!z.iso.date().safeParse(value).success) {
    throw new UsageError(
      `${option} precisa ser uma data válida no formato AAAA-MM-DD.`,
    );
  }
  return value;
}

function limit(value: string | undefined, option: string) {
  if (value === undefined) return 2;
  if (!/^[1-5]$/.test(value))
    throw new UsageError(`${option} precisa ser um inteiro entre 1 e 5.`);
  return Number(value);
}

function configuredEnv() {
  try {
    process.loadEnvFile(".env.local");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new UsageError("Falha ao carregar .env.local.");
    }
  }
  const config = parsePluggyEnv(process.env);
  if (!config) {
    throw new UsageError(
      "Preencha PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET e PLUGGY_ITEM_IDS em .env.local ou use --fixtures.",
    );
  }
  return config;
}

async function main() {
  const options = args();
  if (options.help) {
    console.log(
      "npm run pluggy:check -- [--fixtures] [--from AAAA-MM-DD] [--to AAAA-MM-DD] [--pages 1-5] [--entities 1-5]",
    );
    return;
  }

  const to = validateDay(
    options.to,
    options.fixtures ? "2025-02-28" : new Date().toISOString().slice(0, 10),
    "--to",
  );
  const start = new Date(`${to}T00:00:00.000Z`);
  start.setUTCDate(start.getUTCDate() - 29);
  const from = validateDay(
    options.from,
    options.fixtures && !options.to
      ? "2025-02-01"
      : start.toISOString().slice(0, 10),
    "--from",
  );
  if (from > to)
    throw new UsageError("--from deve ser anterior ou igual a --to.");
  const discovery = {
    dates: { from, to },
    maxPages: limit(options.pages, "--pages"),
    maxEntities: limit(options.entities, "--entities"),
  };

  const fixture = options.fixtures
    ? await import("../tests/fixtures/pluggy.mts")
    : undefined;
  const config = fixture?.fixtureConfig ?? configuredEnv();
  const client = new PluggyClient(config, {
    fetcher: fixture?.fixtureFetch,
    log: (event) => console.error(JSON.stringify(event)),
  });
  const report = await diagnosePluggy(
    client,
    config.itemIds,
    discovery,
    fixture ? Date.UTC(2025, 1, 22) : undefined,
  );
  console.log(
    JSON.stringify({ mode: fixture ? "fixtures" : "live", ...report }, null, 2),
  );
  if (report.authentication === "failed") process.exitCode = 1;
}

try {
  await main();
} catch (error) {
  console.error(
    error instanceof UsageError || error instanceof PluggyEnvError
      ? error.message
      : "Falha inesperada no diagnóstico.",
  );
  process.exitCode = 1;
}
