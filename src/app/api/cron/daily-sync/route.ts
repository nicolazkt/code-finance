import { NextResponse } from "next/server";
import { databaseConfig } from "@/config/database.mts";
import {
  runAutomatedDailySync,
  verifyCronSecret,
} from "@/server/data/auto-sync.mts";
import { createDatabase } from "@/server/data/database.mts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  const authorized = verifyCronSecret(
    request.headers.get("authorization"),
    process.env.CRON_SECRET,
  );
  if (!authorized) {
    return NextResponse.json(
      { error: "unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  let config;
  try {
    config = databaseConfig(process.env);
  } catch {
    return NextResponse.json(
      { status: "disabled", reason: "database-not-configured" },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  const db = createDatabase(config.url);
  try {
    const result = await runAutomatedDailySync(db, {
      env: process.env,
      environment: config.environment,
    });

    return NextResponse.json(result, {
      status: result.status === "failed" ? 500 : 200,
      headers: { "Cache-Control": "no-store" },
    });
  } finally {
    await db.$disconnect();
  }
}
