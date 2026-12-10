import { describe, expect, it } from "vitest";

import { parseAllowedEmails, readAuthSettings } from "@/config/auth.mts";
import {
  readOwnerClaims,
  safeAuthRedirect,
  sessionMaxAge,
  verifiedGoogleIdentity,
} from "@/server/auth/policy.mts";

const email = "owner@example.test";
const allowed = new Set([email]);
const account = {
  provider: "google",
  providerAccountId: "synthetic-google-subject",
};
const profile = { sub: account.providerAccountId, email, email_verified: true };
const origin = "https://finance.example.test";

describe("política de autenticação", () => {
  it("aceita e-mail autorizado e verificado com sub correspondente do Google", () => {
    expect(
      verifiedGoogleIdentity(
        account,
        { ...profile, email: email.toUpperCase() },
        allowed,
      ),
    ).toEqual({ email, subject: profile.sub });
    expect(
      parseAllowedEmails(" owner@example.test, OWNER@example.test "),
    ).toEqual(allowed);
  });

  it.each([
    { email_verified: false },
    { email_verified: "true" },
    { email: "other@example.test" },
    { sub: "another-subject" },
    { sub: "" },
    { sub: undefined },
  ])("rejeita perfil Google incompatível", (change) => {
    expect(
      verifiedGoogleIdentity(account, { ...profile, ...change }, allowed),
    ).toBeNull();
  });

  it("rejeita identidade de outro provedor e sessão sem claims", () => {
    expect(
      verifiedGoogleIdentity(
        { ...account, provider: "other" },
        profile,
        allowed,
      ),
    ).toBeNull();
    expect(readOwnerClaims(null, allowed)).toBeNull();
    expect(readOwnerClaims({ email }, allowed)).toBeNull();
  });

  it("rejeita identidade interna inválida, revogação e expiração absoluta", () => {
    const now = 2_000_000_000_000;
    const token = {
      method: "google",
      sessionVersion: 0,
      email,
      ownerId: "00000000-0000-4000-8000-000000000001",
      googleSubject: profile.sub,
      authenticatedAt: now - 1000,
    };
    expect(readOwnerClaims(token, allowed, now)).toEqual(token);
    const { googleSubject: _subject, ...base } = token;
    void _subject;
    expect(
      readOwnerClaims({ ...base, method: "credentials" }, allowed, now),
    ).toMatchObject({ method: "credentials" });
    expect(readOwnerClaims(base, allowed, now)).toBeNull();
    expect(
      readOwnerClaims({ ...token, ownerId: email }, allowed, now),
    ).toBeNull();
    expect(readOwnerClaims(token, new Set(), now)).toBeNull();
    expect(
      readOwnerClaims(
        token,
        allowed,
        token.authenticatedAt + sessionMaxAge * 1000,
      ),
    ).toBeNull();
    expect(
      readOwnerClaims({ ...token, authenticatedAt: now + 1 }, allowed, now),
    ).toBeNull();
  });

  it("falha fechada sem configuração, com allowlist inválida ou instância pessoal em preview", () => {
    const valid = {
      AUTH_SECRET: "test-only-secret-that-is-long-enough",
      AUTH_GOOGLE_ID: "test-client.apps.googleusercontent.com",
      AUTH_GOOGLE_SECRET: "test-client-secret",
      AUTH_URL: origin,
      CODEFINANCE_ALLOWED_EMAILS: email,
      CODEFINANCE_DB_ENV: "personal",
    };
    expect(readAuthSettings(valid)?.origin).toBe(origin);
    expect(
      readAuthSettings({ ...valid, VERCEL: "1", VERCEL_ENV: "production" })
        ?.origin,
    ).toBe(origin);
    expect(
      readAuthSettings({
        ...valid,
        VERCEL: "1",
        VERCEL_ENV: "production",
        CODEFINANCE_DB_ENV: "development",
      }),
    ).toBeNull();
    expect(readAuthSettings({ ...valid, VERCEL: "1" })).toBeNull();
    expect(
      readAuthSettings({
        ...valid,
        AUTH_GOOGLE_ID: undefined,
        AUTH_GOOGLE_SECRET: undefined,
      })?.google,
    ).toBeNull();
    expect(
      readAuthSettings({ ...valid, AUTH_GOOGLE_ENABLED: "true" })?.google
        ?.clientId,
    ).toBe(valid.AUTH_GOOGLE_ID);
    expect(
      readAuthSettings({
        ...valid,
        AUTH_GOOGLE_ENABLED: "true",
        AUTH_GOOGLE_ID: undefined,
      }),
    ).toBeNull();
    expect(readAuthSettings({})).toBeNull();
    expect(
      readAuthSettings({
        ...valid,
        CODEFINANCE_ALLOWED_EMAILS: email + ",invalid-entry",
      }),
    ).toBeNull();
    expect(readAuthSettings({ ...valid, VERCEL_ENV: "preview" })).toBeNull();
    expect(
      readAuthSettings({ ...valid, CODEFINANCE_DB_ENV: "demo" }),
    ).toBeNull();
    expect(
      readAuthSettings({ ...valid, AUTH_URL: "http://localhost:3000" }),
    ).toBeNull();
    expect(
      readAuthSettings({
        ...valid,
        CODEFINANCE_DB_ENV: "development",
        AUTH_URL: "http://localhost:3000",
      })?.secure,
    ).toBe(false);
  });
});

describe("redirecionamento após autenticação", () => {
  it("permite os destinos locais previstos", () => {
    expect(safeAuthRedirect("/app", origin)).toBe(origin + "/app");
    expect(safeAuthRedirect(origin + "/login", origin)).toBe(origin + "/login");
  });

  it.each([
    "//outside.example.test",
    "https://outside.example.test",
    "/\\outside.example.test",
    "/%2f%2foutside.example.test",
    "https://user@finance.example.test/app",
    "/app?next=https://outside.example.test",
    "/app#token",
    "/api/auth/signout",
  ])("substitui um destino não autorizado", (value) => {
    expect(safeAuthRedirect(value, origin)).toBe(origin + "/login");
  });
});
