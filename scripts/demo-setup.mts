import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import process from "node:process";
import {
  assertSynthetic,
  databaseConfig,
  loadLocalEnv,
} from "../src/config/database.mts";
import { createDatabase } from "../src/server/data/database.mts";
import {
  applyMigrations,
  assertMigrationTarget,
  initializeDatabaseProfile,
} from "./migrate-database.mts";
import {
  DEMO_DEFAULT_PASSWORD,
  DEMO_OWNER_DISPLAY_NAME,
  DEMO_OWNER_EMAIL,
  seedDemoShowcase,
} from "./demo-seed.mts";

const DEFAULT_DEMO_DB_URL =
  "postgresql://codefinance_demo:codefinance_demo_local@127.0.0.1:5439/codefinance_demo";

function ensureLocalDemoEnvFile() {
  if (process.env.DATABASE_URL) {
    return false;
  }
  if (existsSync(".env.local")) {
    loadLocalEnv();
    return false;
  }
  const secret = randomBytes(32).toString("base64url");
  const content = [
    "# Ambiente demonstrativo local gerado por `npm run demo:setup`",
    "# Dados 100% fictícios — nunca reutilizar estas credenciais em produção.",
    `DATABASE_URL=${DEFAULT_DEMO_DB_URL}`,
    "CODEFINANCE_DB_ENV=demo",
    "AUTH_URL=http://localhost:3000",
    `AUTH_SECRET=${secret}`,
    `CODEFINANCE_OWNER_EMAIL=${DEMO_OWNER_EMAIL}`,
    `CODEFINANCE_ALLOWED_EMAILS=${DEMO_OWNER_EMAIL}`,
    "AUTH_GOOGLE_ENABLED=false",
    "CODEFINANCE_ALLOW_REAL_SYNC=false",
    "NANCE_AI_PROVIDER=demo-simulated",
    "",
  ].join("\n");
  writeFileSync(".env.local", content, { encoding: "utf8", mode: 0o600 });
  loadLocalEnv();
  return true;
}

try {
  const createdEnvFile = ensureLocalDemoEnvFile();
  const config = databaseConfig(process.env);
  assertSynthetic(config.environment);
  if (config.environment !== "demo") {
    throw new Error("demo-environment-required");
  }

  const db = createDatabase(config.directUrl);
  try {
    await assertMigrationTarget(db, "demo");
    applyMigrations(config.directUrl);
    await initializeDatabaseProfile(db, "demo");

    const email =
      process.env.CODEFINANCE_OWNER_EMAIL?.trim() || DEMO_OWNER_EMAIL;
    const password =
      process.env.CODEFINANCE_DEMO_PASSWORD?.trim() || DEMO_DEFAULT_PASSWORD;
    const seeded = await seedDemoShowcase(db, { email, password });

    console.log(
      JSON.stringify(
        {
          status: "demo-ready",
          environment: "demo",
          createdEnvFile,
          displayName: DEMO_OWNER_DISPLAY_NAME,
          email: seeded.email,
          demoPassword: password,
          loginUrl: `${process.env.AUTH_URL ?? "http://localhost:3000"}/login`,
          referenceDayIso: seeded.referenceDayIso,
          note: "Todos os dados financeiros são 100% fictícios. Nunca use credenciais de demonstração em produção.",
        },
        null,
        2,
      ),
    );
  } finally {
    await db.$disconnect();
  }
} catch (error) {
  const code = error instanceof Error ? error.message : "demo-setup-failed";
  console.error(
    JSON.stringify({
      status: "failed",
      code,
      hint: "Inicie o PostgreSQL demonstrativo (`docker compose -f docker-compose.demo.yml up -d`) ou configure DATABASE_URL com CODEFINANCE_DB_ENV=demo.",
    }),
  );
  process.exitCode = 1;
}
