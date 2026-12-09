import process from "node:process";
import { z } from "zod";

const environments = z.enum(["development", "test", "demo", "personal"]);
export type Environment = z.infer<typeof environments>;
const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);

export function loadLocalEnv() {
  try {
    process.loadEnvFile(".env.local");
  } catch (error) {
    if (!(
      error instanceof Error &&
      "code" in error &&
      error.code === "ENOENT"
    )) {
      throw new Error("invalid-local-env", { cause: error });
    }
  }
}

function postgresUrl(value: string | undefined, missing: string) {
  if (!value) throw new Error(missing);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("invalid-db-url");
  }
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !url.hostname ||
    url.pathname.length < 2
  ) {
    throw new Error("invalid-db-url");
  }
  if (
    (url.searchParams.has("schema") &&
      url.searchParams.get("schema") !== "public") ||
    url.searchParams.has("options")
  ) {
    throw new Error("invalid-db-url");
  }
  return url;
}

const directHost = (hostname: string) =>
  hostname.replace(/^(ep-[a-z0-9-]+)-pooler\.(?=.*\.neon\.tech$)/, "$1.");

export function databaseConfig(
  env: Readonly<Record<string, string | undefined>>,
) {
  const parsed = environments.safeParse(env.CODEFINANCE_DB_ENV);
  if (!parsed.success) throw new Error("db-environment-required");
  const environment = parsed.data;
  const test = environment === "test";
  const url = postgresUrl(
    test ? env.CODEFINANCE_TEST_DATABASE_URL : env.DATABASE_URL,
    test ? "test-db-url-required" : "db-url-required",
  );
  const local = loopback.has(url.hostname);

  if (test && (!local || url.pathname !== "/codefinance_test")) {
    throw new Error("isolated-test-db-required");
  }
  if (
    !test &&
    (!local || environment === "personal") &&
    (!env.CODEFINANCE_DB_HOST ||
      directHost(url.hostname) !== env.CODEFINANCE_DB_HOST)
  ) {
    throw new Error("db-host-mismatch");
  }
  if (
    !local &&
    !["require", "verify-ca", "verify-full"].includes(
      url.searchParams.get("sslmode") ?? "",
    )
  ) {
    throw new Error("db-tls-required");
  }
  if (
    environment === "development" &&
    url.hostname.endsWith(".neon.tech") &&
    url.pathname !== "/codefinance"
  ) {
    throw new Error("unexpected-development-database");
  }

  const direct =
    test || !env.DIRECT_URL
      ? new URL(url)
      : postgresUrl(env.DIRECT_URL, "direct-url-required");
  if (
    directHost(direct.hostname) !== directHost(url.hostname) ||
    direct.pathname !== url.pathname ||
    direct.username !== url.username ||
    (local && direct.port !== url.port)
  ) {
    throw new Error("migration-target-mismatch");
  }
  if (
    !local &&
    !["require", "verify-ca", "verify-full"].includes(
      direct.searchParams.get("sslmode") ?? "",
    )
  ) {
    throw new Error("db-tls-required");
  }
  direct.hostname = directHost(direct.hostname);
  if (direct.hostname.split(".")[0].endsWith("-pooler"))
    throw new Error("direct-url-required");
  if (!local) {
    url.searchParams.set("sslmode", "verify-full");
    direct.searchParams.set("sslmode", "verify-full");
  }
  return { environment, url: url.toString(), directUrl: direct.toString() };
}

export function assertSynthetic(environment: Environment) {
  if (environment === "personal") throw new Error("synthetic-data-forbidden");
}

export function assertReal(
  environment: Environment,
  enabled: string | undefined,
) {
  if (environment !== "personal" || enabled !== "true")
    throw new Error("real-sync-disabled");
}
