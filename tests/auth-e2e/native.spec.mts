import { expect, test } from "@playwright/test";
import { initializeDevelopmentOwner } from "../../scripts/owner-bootstrap.mts";
import { setOwnerPassword } from "../../src/server/auth/native.mts";
import { createDatabase } from "../../src/server/data/database.mts";
import { authFixture, isolatedNativeTestUrl } from "../fixtures/auth.mts";

const native = "http://127.0.0.1:3102";
const password = "x".repeat(8);
const db = createDatabase(
  isolatedNativeTestUrl(process.env.CODEFINANCE_TEST_NATIVE_DATABASE_URL),
);
let ownerId: string;

test.use({ baseURL: native, reducedMotion: "reduce" });
test.beforeAll(async () => {
  ownerId = await initializeDevelopmentOwner(db, authFixture.email, password);
  await db.loginAttempt.deleteMany();
});
test.afterAll(() => db.$disconnect());

test("entra com senha, encerra a sessão e revoga sessão antiga após redefinição", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(
    page.getByRole("button", { name: "Continuar com Google" }),
  ).toBeDisabled();
  const email = page.getByLabel("E-mail", { exact: true });
  const field = page.getByLabel("Senha", { exact: true });
  const submit = page.getByRole("button", { name: "Entrar", exact: true });
  await expect(email).toHaveAttribute("autocomplete", "username");
  await expect(field).toHaveAttribute("autocomplete", "current-password");
  await expect(field).toHaveAccessibleDescription(
    "Use pelo menos 8 caracteres.",
  );
  await email.fill(authFixture.email);
  await submit.click();
  await expect(field).toBeFocused();
  await field.fill("🌱".repeat(7));
  expect(
    await field.evaluate(
      (input: HTMLInputElement) => input.validity.patternMismatch,
    ),
  ).toBe(true);
  await field.fill("🌱".repeat(8));
  expect(
    await field.evaluate((input: HTMLInputElement) => input.validity.valid),
  ).toBe(true);
  await field.fill(password + " wrong");
  await page.getByRole("button", { name: "Mostrar senha" }).click();
  await expect(field).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Ocultar senha" }).click();
  await expect(field).toHaveAttribute("type", "password");
  await submit.click();
  await expect(
    page.getByRole("alert").filter({ hasText: "E-mail ou senha inválidos" }),
  ).toBeVisible();
  await expect(email).toHaveValue(authFixture.email);

  async function signIn() {
    await email.fill(authFixture.email);
    await field.fill(password);
    await submit.click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(
      page.getByRole("heading", { name: "Área privada" }),
    ).toBeVisible();
    await expect(page.getByText(authFixture.email)).toBeVisible();
    const session = await page.request.get("/api/private/session");
    expect(session.status()).toBe(200);
    const body = await session.text();
    expect(body).toContain(authFixture.email);
    expect(body).not.toContain(ownerId);
    expect(body).not.toContain("sessionVersion");
  }

  await signIn();
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get("/api/private/session")).status()).toBe(401);

  await signIn();
  await setOwnerPassword(
    db,
    "development",
    authFixture.email,
    password + " rotated",
  );
  expect((await page.request.get("/api/private/session")).status()).toBe(401);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login$/);
});

test("mantém Google fora dos providers e protege o callback direto", async ({
  request,
}) => {
  const providers = await request.get("/api/auth/providers");
  expect(Object.keys(await providers.json())).toEqual(["credentials"]);
  expect((await request.get("/api/auth/signin/google")).status()).toBe(404);
  expect((await request.post("/api/auth/callback/google")).status()).toBe(404);
  const withoutCsrf = await request.post("/api/auth/callback/credentials", {
    form: { email: authFixture.email, password },
    maxRedirects: 0,
  });
  expect(
    withoutCsrf
      .headersArray()
      .some(
        ({ name, value }) =>
          name.toLowerCase() === "set-cookie" &&
          value.startsWith("authjs.session-token="),
      ),
  ).toBe(false);
});
