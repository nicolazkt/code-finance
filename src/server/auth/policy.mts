import { z } from "zod";
import { emailAddress } from "../../validation/credentials.mts";

export const sessionMaxAge = 8 * 60 * 60;

const subject = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[!-~]+$/);
const googleProfile = z.object({
  sub: subject,
  email: emailAddress,
  email_verified: z.literal(true),
});
const claimsBase = z.object({
  ownerId: z.uuid(),
  email: emailAddress,
  sessionVersion: z.int().nonnegative(),
  authenticatedAt: z.int().positive(),
});
const claims = z.discriminatedUnion("method", [
  claimsBase.extend({ method: z.literal("credentials") }),
  claimsBase.extend({ method: z.literal("google"), googleSubject: subject }),
]);
const returnPaths = new Set(["/", "/app", "/login"]);

export type OwnerClaims = z.infer<typeof claims>;
export type GoogleIdentity = { email: string; subject: string };

export function verifiedGoogleIdentity(
  account: { provider: string; providerAccountId: string } | null | undefined,
  profile: unknown,
  allowed: ReadonlySet<string>,
): GoogleIdentity | null {
  if (account?.provider !== "google") return null;
  const verified = googleProfile.safeParse(profile);
  if (
    !verified.success ||
    verified.data.sub !== account.providerAccountId ||
    !allowed.has(verified.data.email)
  ) {
    return null;
  }
  return { email: verified.data.email, subject: verified.data.sub };
}

export function readOwnerClaims(
  token: unknown,
  allowed: ReadonlySet<string>,
  now = Date.now(),
): OwnerClaims | null {
  const result = claims.safeParse(token);
  if (!result.success) return null;
  const value = result.data;
  if (
    !allowed.has(value.email) ||
    value.authenticatedAt > now ||
    now - value.authenticatedAt >= sessionMaxAge * 1000
  )
    return null;
  return value;
}

export function safeAuthRedirect(destination: string, origin: string) {
  // Treat only canonical paths as valid. URL normalization can hide backslashes or dot segments.
  if (returnPaths.has(destination)) return origin + destination;
  if ([...returnPaths].some((path) => destination === origin + path))
    return destination;
  if (destination === origin) return origin;
  return origin + "/login";
}
