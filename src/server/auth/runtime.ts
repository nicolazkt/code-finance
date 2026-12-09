import "server-only";

import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";

import { readAuthSettings } from "@/config/auth.mts";
import { databaseConfig } from "@/config/database.mts";
import { createDatabase } from "@/server/data/database.mts";
import {
  bindVerifiedGoogle,
  verifyBoundOwner,
  ownerHandle,
} from "./identity.mts";
import {
  readOwnerClaims,
  safeAuthRedirect,
  sessionMaxAge,
  verifiedGoogleIdentity,
} from "./policy.mts";

let pool:
  { url: string; client: ReturnType<typeof createDatabase> } | undefined;

export function authRuntime() {
  const settings = readAuthSettings(process.env);
  if (!settings) return null;

  let target: ReturnType<typeof databaseConfig>;
  try {
    target = databaseConfig(process.env);
  } catch {
    return null;
  }
  if (target.environment !== settings.environment) return null;
  if (!pool || pool.url !== target.url)
    pool = { url: target.url, client: createDatabase(target.url) };
  const db = pool.client;

  const config = {
    secret: settings.secret,
    basePath: "/api/auth",
    trustHost: true, // AUTH_URL is validated above and pins all Auth.js action URLs.
    useSecureCookies: settings.secure,
    session: { strategy: "jwt", maxAge: sessionMaxAge },
    providers: [
      Google({
        clientId: settings.clientId,
        clientSecret: settings.clientSecret,
        checks: ["pkce", "state", "nonce"],
        authorization: { params: { scope: "openid email" } },
      }),
    ],
    pages: { signIn: "/login", error: "/login" },
    logger: {
      error: () => {
        console.error("codefinance-auth-error");
      },
      warn: () => {},
      debug: () => {},
    },
    callbacks: {
      async signIn({ account, profile }) {
        const identity = verifiedGoogleIdentity(
          account,
          profile,
          settings.allowed,
        );
        return (
          identity !== null &&
          Boolean(await bindVerifiedGoogle(db, settings.environment, identity))
        );
      },
      async jwt({ token, account, profile }) {
        if (account) {
          const identity = verifiedGoogleIdentity(
            account,
            profile,
            settings.allowed,
          );
          if (!identity) return null;
          const owner = await db.user.findFirst({
            where: {
              handle: ownerHandle,
              authEmail: identity.email,
              googleSubject: identity.subject,
            },
            select: { id: true },
          });
          if (!owner) return null;
          return {
            ownerId: owner.id,
            email: identity.email,
            googleSubject: identity.subject,
            authenticatedAt: Date.now(),
          };
        }
        const claims = readOwnerClaims(token, settings.allowed);
        return claims &&
          (await verifyBoundOwner(db, settings.environment, claims))
          ? token
          : null;
      },
      session({ session, token }) {
        const claims = readOwnerClaims(token, settings.allowed);
        return {
          expires: session.expires,
          ...(claims && { user: { email: claims.email } }),
        };
      },
      redirect({ url }) {
        return safeAuthRedirect(url, settings.origin);
      },
    },
  } satisfies NextAuthConfig;
  return { settings, db, ...NextAuth(config) };
}
