import { expect, test } from "@playwright/test";
import { encode } from "next-auth/jwt";
import { createDatabase } from "../../src/server/data/database.mts";
import { ownerHandle } from "../../src/server/auth/identity.mts";
import { authFixture, isolatedPersonalTestUrl } from "../fixtures/auth.mts";

const cookieName = "__Secure-authjs.session-token";
let ownerId: string;

test.beforeAll(async () => {
  const db = createDatabase(
    isolatedPersonalTestUrl(process.env.CODEFINANCE_TEST_PERSONAL_DATABASE_URL),
  );
  try {
    const owner = await db.user.findUniqueOrThrow({
      where: { handle: ownerHandle },
      select: { id: true },
    });
    ownerId = owner.id;
  } finally {
    await db.$disconnect();
  }
});

async function sessionCookie(maxAge = 120, owner = ownerId) {
  const token = await encode({
    secret: authFixture.secret,
    salt: cookieName,
    maxAge,
    token: {
      method: "google",
      sessionVersion: 0,
      ownerId: owner,
      email: authFixture.email,
      googleSubject: authFixture.subject,
      authenticatedAt: Date.now(),
    },
  });
  return { Cookie: cookieName + "=" + token };
}

test("abre área autenticada sem devolver o identificador interno em HTML ou API", async ({
  request,
}) => {
  const headers = await sessionCookie();
  const page = await request.get("/app", { headers, maxRedirects: 0 });
  expect(page.status()).toBe(200);
  const html = await page.text();
  expect(html).toContain("Visão geral");
  const settings = await request.get("/app/configuracoes", {
    headers,
    maxRedirects: 0,
  });
  expect(settings.status()).toBe(200);
  const settingsHtml = await settings.text();
  expect(settingsHtml).toContain(authFixture.email);
  expect(settingsHtml).toContain("Sair");
  for (const content of [html, settingsHtml]) {
    expect(content).not.toContain(ownerId);
    expect(content).not.toContain(authFixture.subject);
  }
  for (const endpoint of ["/api/auth/session", "/api/private/session"]) {
    const result = await request.get(endpoint, { headers });
    expect(result.status()).toBe(200);
    const body = await result.text();
    expect(body).toContain(authFixture.email);
    expect(body).not.toContain(ownerId);
    expect(body).not.toContain(authFixture.subject);
  }
});

test("bloqueia cookie inválido, expirado ou vinculado a outro User", async ({
  request,
}) => {
  for (const headers of [
    { Cookie: cookieName + "=invalid" },
    await sessionCookie(-90),
    await sessionCookie(120, "00000000-0000-4000-8000-000000000099"),
  ]) {
    const response = await request.get("/api/private/session", { headers });
    expect(response.status()).toBe(401);
  }
});

test("registra Google somente quando habilitado com credenciais completas", async ({
  request,
}) => {
  const response = await request.get("/api/auth/providers");
  const providers = await response.json();
  expect(Object.keys(providers).sort()).toEqual(["credentials", "google"]);
  expect(providers.google.callbackUrl).toBe(
    authFixture.origin + "/api/auth/callback/google",
  );
});

test("o logout HTTP exige CSRF e redireciona dentro da origem configurada", async ({
  request,
}) => {
  const headers = await sessionCookie();
  const noCsrf = await request.post("/api/auth/signout", {
    headers,
    form: { callbackUrl: "https://outside.example.test" },
    maxRedirects: 0,
  });
  expect(noCsrf.status()).toBeGreaterThanOrEqual(300);
  expect(noCsrf.headers().location ?? "").not.toContain("outside.example.test");
  expect(
    noCsrf
      .headersArray()
      .some(
        ({ name, value }) =>
          name.toLowerCase() === "set-cookie" &&
          value.startsWith(cookieName + "=;"),
      ),
  ).toBe(false);

  const csrf = await request.get("/api/auth/csrf", { headers });
  const { csrfToken } = await csrf.json();
  const csrfCookie = csrf
    .headersArray()
    .find(
      ({ name, value }) =>
        name.toLowerCase() === "set-cookie" &&
        value.startsWith("__Host-authjs.csrf-token="),
    )
    ?.value.split(";")[0];
  expect(csrfCookie).toBeTruthy();
  const signout = await request.post("/api/auth/signout", {
    headers: { Cookie: headers.Cookie + "; " + csrfCookie },
    form: { csrfToken, callbackUrl: "https://outside.example.test" },
    maxRedirects: 0,
  });
  expect(signout.headers().location).toBe(authFixture.origin + "/login");
  expect(
    signout
      .headersArray()
      .some(
        ({ name, value }) =>
          name.toLowerCase() === "set-cookie" &&
          value.startsWith(cookieName + "=;"),
      ),
  ).toBe(true);
});
