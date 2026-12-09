import { createHmac } from "node:crypto";
import { isIP } from "node:net";

import type { PrismaClient } from "../../generated/prisma/client.mts";

class LoginLimited extends Error {}

export function vercelLoginOrigin(headers: Headers, onVercel: boolean) {
  if (!onVercel) return null;
  const ip = headers.get("x-vercel-forwarded-for")?.trim();
  return ip && isIP(ip) ? ip : null;
}

export async function reserveLoginAttempt(
  db: PrismaClient,
  secret: string,
  email: string,
  origin: string | null,
) {
  // Fixed HMAC buckets limit cardinality without storing emails or origin addresses.
  const bucket = (kind: string, input: string) =>
    kind +
    "-" +
    createHmac("sha256", secret)
      .update(kind + ":" + input)
      .digest("hex")
      .slice(0, 3);
  const limits: [string, number][] = [["global", 30]];
  if (origin) limits.push([bucket("origin", origin), 12]);
  limits.push([bucket("identity", email), 8]);

  try {
    await db.$transaction(async (tx) => {
      // Always acquire the same lock order. A rejected attempt rolls back all reservations.
      for (const [key, limit] of limits) {
        const reserved = await tx.$queryRaw<{ attempts: number }[]>`
          INSERT INTO "LoginAttempt" ("bucket", "attempts", "expiresAt")
          VALUES (${key}, 1, statement_timestamp() + interval '5 minutes')
          ON CONFLICT ("bucket") DO UPDATE SET
            "attempts" = CASE
              WHEN "LoginAttempt"."expiresAt" <= statement_timestamp() THEN 1
              ELSE "LoginAttempt"."attempts" + 1 END,
            "expiresAt" = CASE
              WHEN "LoginAttempt"."expiresAt" <= statement_timestamp() THEN EXCLUDED."expiresAt"
              ELSE "LoginAttempt"."expiresAt" END
          WHERE "LoginAttempt"."expiresAt" <= statement_timestamp()
             OR "LoginAttempt"."attempts" < ${limit}
          RETURNING "attempts"
        `;
        if (reserved.length === 0) throw new LoginLimited();
      }
    });
    return true;
  } catch (error) {
    if (error instanceof LoginLimited) return false;
    throw error;
  }
}
