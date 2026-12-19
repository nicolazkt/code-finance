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

test("exibe o login nos temas claro, escuro e AMOLED sem rolagem horizontal", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // Apenas 3 opções principais no seletor de temas (AMOLED só aparece dentro de Escuro)
  await expect(
    page.getByRole("switch", { name: "Preto absoluto (AMOLED)" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Tema escuro" }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  const amoledSwitch = page.getByRole("switch", {
    name: "Preto absoluto (AMOLED)",
  });
  await expect(amoledSwitch).toBeVisible();
  await amoledSwitch.click();
  await expect(page.locator("html")).toHaveClass(/\bamoled\b/);
  expect(
    await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
  ).toBe("rgb(0, 0, 0)");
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
    "nance",
    "orcamentos",
    "metas",
    "assinaturas",
    "notificacoes",
    "relatorios",
    "configuracoes",
  ]) {
    const response = await request.get(`/app/${section}`, { maxRedirects: 0 });
    expect(response.status(), section).toBe(307);
    expect(response.headers().location).toBe("/login");
  }

  // Rotas de cron e APIs privadas permanecem protegidas sem credenciais
  const cronRes = await request.get("/api/cron/daily-sync");
  expect(cronRes.status()).toBe(401);
  const notifRes = await request.get("/api/private/notifications");
  expect(notifRes.status()).toBe(401);
  const pushRes = await request.get("/api/private/push/subscribe");
  expect(pushRes.status()).toBe(401);
  const nanceChatRes = await request.post("/api/private/nance/chat", {
    data: { message: "Olá" },
  });
  expect(nanceChatRes.status()).toBe(401);
  const nanceConvRes = await request.get("/api/private/nance/conversations");
  expect(nanceConvRes.status()).toBe(401);

  // PWA: manifest, Service Worker e tela offline segura sem dados privados
  const manifestRes = await request.get("/manifest.webmanifest");
  expect(manifestRes.status()).toBe(200);
  const manifest = await manifestRes.json();
  expect(manifest.name).toBe("Code Finance");
  expect(manifest.display).toBe("standalone");

  const swRes = await request.get("/sw.js");
  expect(swRes.status()).toBe(200);
  expect(swRes.headers()["cache-control"]).toContain("no-store");

  const offlineRes = await request.get("/offline");
  expect(offlineRes.status()).toBe(200);
});
