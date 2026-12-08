import { expect, test } from "@playwright/test";

test("identifica a fundação e cabe na largura da janela", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole("heading", { level: 1, name: "Code Finance" }),
  ).toBeVisible();
  await expect(
    page.getByText("Ambiente de desenvolvimento", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
});

test("segue o sistema e preserva a preferência explícita após recarregar", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveClass(/\bdark\b/);

  const light = page.getByRole("button", { name: "Tema claro", exact: true });
  await expect(light).toBeEnabled();
  await light.focus();
  await expect(light).toBeFocused();
  await light.press("Enter");
  await expect(light).toHaveAttribute("aria-pressed", "true");
  await expect(html).toHaveClass(/\blight\b/);

  await page.reload();
  await expect(html).toHaveClass(/\blight\b/);

  await page.getByRole("button", { name: "Tema do sistema" }).click();
  await expect(html).toHaveClass(/\bdark\b/);
});
