import process from "node:process";
import {
  assertSynthetic,
  databaseConfig,
  loadLocalEnv,
} from "../src/config/database.mts";
import { createDatabase } from "../src/server/data/database.mts";
import { resetDemoShowcase } from "./demo-seed.mts";

try {
  if (!process.argv.includes("--confirm-demo-reset")) {
    throw new Error("explicit-demo-reset-confirmation-required");
  }
  loadLocalEnv();
  const config = databaseConfig(process.env);
  assertSynthetic(config.environment);
  if (config.environment !== "demo") {
    throw new Error("demo-environment-required");
  }

  const db = createDatabase(config.url);
  try {
    await resetDemoShowcase(db);
    console.log(
      JSON.stringify({ status: "demo-cleared", environment: "demo" }),
    );
  } finally {
    await db.$disconnect();
  }
} catch (error) {
  console.error(
    JSON.stringify({
      status: "failed",
      code: error instanceof Error ? error.message : "demo-reset-failed",
    }),
  );
  process.exitCode = 1;
}
