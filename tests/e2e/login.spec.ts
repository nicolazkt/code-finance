import { expect, test } from "@playwright/test";

test("mantém a página e o handler privados inacessíveis sem sessão", async ({
  page,
  request,
}) => {
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole("heading", { name: "Entrar", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Continuar com Google" }),
  ).toBeDisabled();
  await expect(page.getByRole("status")).toContainText(
    "ainda não está configurado",
  );
  const response = await request.get("/api/private/session");
  expect(response.status()).toBe(401);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(await response.json()).toEqual({ error: "unauthorized" });
});

test("exibe o login nos dois temas sem rolagem horizontal", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Tema escuro" }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("protege o acesso direto a todos os módulos", async ({ request }) => {
  for (const section of [
    "transacoes",
    "contas",
    "cartoes",
    "investimentos",
    "receitas",
    "despesas",
    "transacoes/categorias",
    "insights",
    "saude",
    "orcamentos",
    "metas",
    "relatorios",
    "configuracoes",
  ]) {
    const response = await request.get(`/app/${section}`, { maxRedirects: 0 });
    expect(response.status(), section).toBe(307);
    expect(response.headers().location).toBe("/login");
  }
});
