import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Decimal } from "decimal.js";
import { initializeDevelopmentOwner } from "../../scripts/owner-bootstrap.mts";
import { setOwnerPassword } from "../../src/server/auth/native.mts";
import { seedDevelopmentWorkspace } from "../../scripts/financial-workspace-fixtures.mts";
import { createDatabase } from "../../src/server/data/database.mts";
import { readFinanceDashboard } from "../../src/server/data/finance-dashboard.mts";
import {
  brazilianFixedIncomeIrRate,
  brazilianIofRate,
} from "../../src/domain/finance/cdb-retrospective.mts";
import { experienceRange } from "../../src/domain/finance/experience-analytics.mts";
import {
  addDays,
  currentBrazilianDay,
  isoDay,
} from "../../src/domain/finance/values.mts";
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
  ).toHaveCount(0);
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
      page.getByRole("heading", {
        name: /^(Bom dia|Boa tarde|Boa noite|Boa madrugada)/,
      }),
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

test("navega no shell, oferece menu acessível e renderiza a matriz visual", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(60000);
  await initializeDevelopmentOwner(db, authFixture.email, password);
  await page.goto("/login");
  await page.getByLabel("E-mail", { exact: true }).fill(authFixture.email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByText("Nenhuma conexão registrada.")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Patrimônio líquido" }),
  ).toBeVisible();
  await expect(
    page.getByText("Nenhuma movimentação no período."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ocultar valores" }).click();
  await expect(
    page.getByRole("button", { name: "Mostrar valores" }),
  ).toBeEnabled();
  await expect(page.locator("[data-health-state]").first()).toHaveAttribute(
    "data-health-state",
    "private",
  );
  await page.getByRole("link", { name: "3 meses" }).click();
  await expect(page).toHaveURL(/periodo=quarter/);
  await expect(
    page.getByRole("button", { name: "Mostrar valores" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Este mês" }).click();
  await page.getByRole("button", { name: "Mostrar valores" }).click();
  await expect(
    page.getByRole("button", { name: "Ocultar valores" }),
  ).toBeEnabled();
  await page.screenshot({
    path: testInfo.outputPath("workspace-sem-conexoes.png"),
  });

  const skip = page.getByRole("link", { name: "Ir para o conteúdo" });
  await skip.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  const desktop = page.getByRole("navigation", { name: "Navegação principal" });
  await page.getByRole("button", { name: "Recolher barra lateral" }).click();
  await page.getByRole("button", { name: "Expandir barra lateral" }).click();
  await page.getByRole("button", { name: "Recolher barra lateral" }).click();
  await expect(
    page.getByRole("button", { name: "Expandir barra lateral" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Ocultar valores" }),
  ).toBeEnabled();
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Expandir barra lateral" }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("workspace-menu-desktop-recolhido.png"),
  });
  await page.getByRole("button", { name: "Expandir barra lateral" }).click();
  await expect(
    page.getByRole("button", { name: "Ocultar valores" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: /^Tema:/ }).click();
  await page.getByRole("menuitemradio", { name: "Claro" }).click();
  await page.getByRole("button", { name: /^Tema:/ }).click();
  await page.getByRole("menuitemradio", { name: "Escuro" }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.getByRole("button", { name: /^Tema:/ }).click();
  await page.getByRole("menuitemradio", { name: "Sistema" }).click();
  await page.waitForLoadState("networkidle");
  const transactions = desktop.getByRole("link", { name: "Transações" });
  await transactions.click();
  await expect(
    page.getByRole("heading", { name: "Transações", exact: true }),
  ).toBeVisible();
  await expect(transactions).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Nenhuma movimentação encontrada")).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("workspace-financial-extrato-vazio.png"),
  });
  await desktop.getByRole("link", { name: "Configurações" }).click();
  const main = page.getByRole("main");
  await expect(main.getByText(authFixture.email)).toBeVisible();
  await expect(main.getByText("Disponível futuramente")).toBeVisible();
  await main.getByRole("radio", { name: /Escuro/ }).check({ force: true });
  await main.getByRole("button", { name: "Salvar preferências" }).click();
  await expect(main.getByText("Preferências salvas.")).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(main.getByRole("radio", { name: /Escuro/ })).toBeChecked();
  await main.getByRole("switch", { name: "Preto puro" }).click();
  await main.getByRole("button", { name: "Salvar preferências" }).click();
  await expect(main.getByText("Preferências salvas.")).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/\bamoled\b/);
  await expect
    .poll(() =>
      page.evaluate(() => getComputedStyle(document.body).backgroundColor),
    )
    .toBe("rgb(0, 0, 0)");
  await page.reload();
  await expect(
    main.getByRole("switch", { name: "Preto puro" }),
  ).toHaveAttribute("aria-checked", "true");
  await main.getByRole("radio", { name: /Sistema/ }).check({ force: true });
  await main.getByRole("button", { name: "Salvar preferências" }).click();
  await expect(main.getByText("Preferências salvas.")).toBeVisible();

  await db.$transaction(async (tx) => {
    const connection = await tx.bankConnection.create({
      data: {
        userId: ownerId,
        source: "FIXTURE",
        externalId: "visual-workspace-connection",
        availability: "AVAILABLE",
        lastSuccessfulSyncAt: new Date("2026-12-01T15:00:00Z"),
      },
    });
    await tx.bankConnection.create({
      data: {
        userId: ownerId,
        source: "FIXTURE",
        externalId: "visual-workspace-expired",
        availability: "EXPIRED",
      },
    });
    await tx.account.create({
      data: {
        userId: ownerId,
        connectionId: connection.id,
        type: "BANK",
        externalId: "visual-workspace-account",
      },
    });
  });

  const auth = await page.context().storageState();
  const viewports = [
    { label: "desktop", width: 1440, height: 900 },
    { label: "notebook", width: 1366, height: 768 },
    { label: "tablet", width: 768, height: 1024 },
    { label: "mobile", width: 390, height: 844 },
    { label: "compacto", width: 360, height: 800 },
  ];
  for (const { label, width, height } of viewports) {
    for (const theme of ["light", "dark"] as const) {
      const device = await browser.newContext({
        viewport: { width, height },
        colorScheme: theme,
        reducedMotion: "reduce",
        hasTouch: width < 1024,
        storageState: auth,
      });
      try {
        const screen = await device.newPage();
        await screen.goto(native + "/app");
        await expect(
          screen.getByRole("heading", {
            name: /^(Bom dia|Boa tarde|Boa noite|Boa madrugada)/,
          }),
        ).toBeVisible();
        await expect(screen.locator("html")).toHaveClass(
          new RegExp(`\\b${theme}\\b`),
        );
        await expect(
          screen.getByRole("list", { name: "Estados das conexões" }),
        ).toContainText(/Autorização expirada\s*1/);
        expect(
          await screen.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        if (width < 1024) {
          const investments = screen
            .getByRole("navigation", { name: "Navegação móvel" })
            .getByRole("link", { name: "Investimentos" });
          const tab = await investments.evaluate((link) => {
            const label = document.createRange();
            label.selectNodeContents(link.querySelector("span")!);
            return {
              lines: label.getClientRects().length,
              width: link.getBoundingClientRect().width,
              height: link.getBoundingClientRect().height,
            };
          });
          expect(tab.lines).toBe(1);
          expect(tab.width).toBeGreaterThanOrEqual(44);
          expect(tab.height).toBeGreaterThanOrEqual(44);
        }
        await screen.evaluate(() => document.fonts.ready);
        await screen.screenshot({
          path: testInfo.outputPath(`workspace-${label}-${theme}.png`),
        });

        if (label === "mobile" && theme === "dark") {
          await screen.evaluate(() =>
            window.scrollTo(0, document.documentElement.scrollHeight),
          );
          await expect(
            screen.getByText("Movimentações recentes"),
          ).toBeInViewport();
          await screen.screenshot({
            path: testInfo.outputPath("workspace-mobile-rolagem-dark.png"),
          });
          await screen.evaluate(() => window.scrollTo(0, 0));
          const mobile = screen.getByRole("navigation", {
            name: "Navegação móvel",
          });
          await expect(
            mobile.getByRole("link", { name: "Visão geral" }),
          ).toHaveAttribute("aria-current", "page");
          const more = mobile.getByRole("button", {
            name: "Mais",
            exact: true,
          });
          const menu = screen.getByRole("dialog", { name: "Mais áreas" });
          await more.press("Enter");
          await expect(menu).toBeVisible();
          await expect(
            screen.locator('[aria-controls="workspace-more"]'),
          ).toHaveAttribute("aria-expanded", "true");
          await expect(
            menu.getByRole("button", { name: "Fechar mais áreas" }),
          ).toBeFocused();
          await screen.screenshot({
            path: testInfo.outputPath("workspace-menu-mobile-dark.png"),
          });
          await screen.keyboard.press("Escape");
          await expect(menu).toBeHidden();
          await expect(more).toBeFocused();
          await more.click();
          await menu.getByRole("link", { name: "Contas" }).click();
          await expect(
            screen.getByRole("heading", { name: "Contas", exact: true }),
          ).toBeVisible();
          await expect(menu).toBeHidden();
          await more.click();
          await expect(
            menu.getByRole("link", { name: "Contas" }),
          ).toHaveAttribute("aria-current", "page");
          await menu.getByRole("link", { name: "Configurações" }).click();
          await screen
            .getByRole("button", { name: "Sair", exact: true })
            .click();
          await expect(screen).toHaveURL(/\/login$/);
        }
      } finally {
        await device.close();
      }
    }
  }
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

test("consulta contas, pesquisa, revisa e vincula transações e consulta faturas", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120000);
  await initializeDevelopmentOwner(db, authFixture.email, password);
  await db.experiencePreference.deleteMany({ where: { userId: ownerId } });
  await seedDevelopmentWorkspace(db, "development");
  const count = await db.transaction.count({ where: { userId: ownerId } });
  await seedDevelopmentWorkspace(db, "development");
  expect(await db.transaction.count({ where: { userId: ownerId } })).toBe(
    count,
  );

  await page.goto("/login");
  await page.getByLabel("E-mail", { exact: true }).fill(authFixture.email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
  const response = await page.goto("/app/contas");
  expect(response?.headers()["cache-control"]).toContain("no-store");
  await expect(
    page.getByRole("button", { name: "Sincronizar conexão" }).first(),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Sincronizar todas" }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: /Corrente Aurora/ }).click();
  await expect(page.getByText("Saldo automaticamente investido")).toBeVisible();
  const treatment = page.getByLabel("Relação do saldo com os investimentos");
  await treatment.focus();
  await expect(treatment).toBeFocused();
  await treatment.selectOption("EXCLUDES");
  const saveTreatment = page.getByRole("button", {
    name: "Salvar tratamento do saldo",
  });
  await saveTreatment.click();
  await expect(
    page.getByRole("status").filter({ hasText: "Tratamento do saldo salvo." }),
  ).toBeVisible();
  await page.reload();
  await expect(treatment).toHaveValue("EXCLUDES");
  await treatment.selectOption("");
  await saveTreatment.click();
  await expect(
    page.getByRole("status").filter({ hasText: "Tratamento do saldo salvo." }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("workspace-financial-detalhe-conta.png"),
  });
  await page
    .getByRole("link", { name: "Ver movimentações desta conta" })
    .click();
  const search = page.getByRole("searchbox", {
    name: "Buscar movimentações",
  });
  await search.fill("Mercado da Praça");
  await page.getByRole("button", { name: "Filtrar", exact: true }).click();
  await expect(page).toHaveURL(/q=Mercado/);
  await expect(
    page.getByRole("link", { name: /Mercado da Praça/ }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("workspace-financial-extrato-filtrado.png"),
  });
  await page
    .getByRole("button", { name: "Opções de Mercado da Praça" })
    .click();
  const preview = page.getByRole("dialog", { name: "Mercado da Praça" });
  await expect(preview).toBeVisible();
  await preview
    .getByLabel("Categoria", { exact: true })
    .selectOption({ label: "Supermercado" });
  await preview.getByRole("button", { name: "Atualizar categoria" }).click();
  await expect(preview.getByRole("status")).toHaveText("Categoria atualizada.");
  await page.screenshot({
    path: testInfo.outputPath("workspace-financial-detalhe-rapido.png"),
  });
  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Opções de Mercado da Praça" }),
  ).toBeFocused();
  await page.getByRole("link", { name: /Mercado da Praça/ }).click();
  const chosenCategory = await page
    .getByLabel("Em qual categoria ela se encaixa?")
    .selectOption({ label: "Alimentação" });
  await page.getByRole("button", { name: "Salvar escolha" }).click();
  await expect(page.getByText("Escolha salva.")).toBeVisible();
  await expect(
    page.getByLabel("Em qual categoria ela se encaixa?"),
  ).toHaveValue(chosenCategory[0]);
  await page.getByText("Detalhes técnicos e revisão avançada").click();
  await expect(
    page
      .getByText("Categoria original", { exact: true })
      .locator("xpath=following-sibling::dd"),
  ).toHaveText("Supermercado");
  await expect(page.getByLabel("Estado de revisão")).toHaveValue("REVIEWED");
  await page.getByText("Escolha salva.").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: testInfo.outputPath("workspace-financial-revisao-salva.png"),
  });

  await page
    .getByText("Criar regra a partir desta movimentação", { exact: true })
    .click();
  const createRule = page.getByRole("region", {
    name: "Classificar esta movimentação",
  });
  await expect(createRule.getByLabel("Descrição original")).toHaveValue(
    "Mercado da Praça",
  );
  await createRule.getByLabel("Nome da regra").fill("Revisão Mercado da Praça");
  await createRule
    .getByLabel("Classificação aplicada")
    .selectOption("ADJUSTMENT");
  await createRule
    .getByRole("button", { name: "Criar regra", exact: true })
    .click();
  await expect(
    createRule.getByRole("status").filter({ hasText: "Regra salva." }),
  ).toBeVisible();

  await page.goto("/app/transacoes?q=Mercado%20da%20Pra%C3%A7a");
  await page.getByRole("button", { name: "Revisar em lote" }).click();
  const applyBatch = page.getByRole("button", { name: "Aplicar à seleção" });
  await expect(applyBatch).toBeDisabled();
  const movement = page.getByRole("checkbox", {
    name: /Selecionar Mercado da Praça/,
  });
  await movement.focus();
  await movement.press("Space");
  await expect(movement).toBeChecked();
  await expect(
    page.getByRole("link", { name: "Criar regra da seleção" }),
  ).toHaveAttribute("href", /selecao=[a-f0-9-]+#regras/);
  await page
    .getByLabel("Categoria para a seleção")
    .selectOption({ label: "Compras" });
  await page.getByLabel("Substituir decisões manuais da seleção").check();
  await applyBatch.click();
  await expect(
    page.getByRole("status").filter({ hasText: /1 categoria alterada/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Mercado da Praça/ }),
  ).toContainText("Compras");

  await page.goto("/app/transacoes/categorias");
  await page.getByRole("link", { name: /^Compras/ }).click();
  await expect(
    page.getByRole("heading", { name: "Compras", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Mercado da Praça/ }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("workspace-financial-categoria-detalhe.png"),
  });
  await page
    .getByRole("main")
    .getByRole("link", { name: "Categorias", exact: true })
    .click();
  await page.getByRole("button", { name: "Reclassificar histórico" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Histórico reclassificado." }),
  ).toBeVisible();

  await page.goto("/app/transacoes");
  const reclassified = page.getByRole("link", { name: /Mercado da Praça/ });
  await expect(reclassified).toContainText("Ajuste");
  await expect(reclassified).toContainText("Compras");
  await page.getByRole("link", { name: /Transferência enviada/ }).click();
  await page.getByLabel("Movimentação candidata").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Confirmar vínculo" }).click();
  await expect(
    page.getByText("Transferência vinculada.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Desfazer vínculo" }).click();
  await expect(
    page.getByText("Vínculo removido.", { exact: true }),
  ).toBeVisible();

  await page.goto("/app/cartoes");
  await page.getByRole("link", { name: /Aurora Platinum/ }).click();
  await expect(
    page.getByRole("heading", { name: "Previsões de fatura" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: /Vence em/ })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Fatura", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Parcela 3 de 4/)).toBeVisible();
  await page.getByRole("link", { name: "Fatura anterior" }).click();
  await expect(page.getByText(/Parcela 2 de 4/)).toBeVisible();
  await expect(page.getByText(/PIX/)).toBeVisible();
  await page.goto("/app/transacoes?from=invalid");
  await expect(
    page.getByRole("heading", { name: "Filtros inválidos" }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("workspace-financial-filtros-invalidos.png"),
  });

  const dashboardResponse = await page.goto("/app");
  expect(dashboardResponse?.headers()["cache-control"]).toContain("no-store");
  const assets = page.getByRole("region", { name: "Patrimônio líquido" });
  await expect(assets.getByText(/R\$\s*2\.000,00/)).toBeVisible();
  await page.getByRole("button", { name: "Ocultar valores" }).click();
  await expect(assets.getByLabel("Valor oculto").first()).toBeVisible();
  await expect(page.getByText(/R\$\s*2\.000,00/)).toHaveCount(0);

  const maskedInvestments = await page.goto("/app/investimentos");
  await expect(
    page.getByRole("heading", { name: "Investimentos", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/R\$\s*2\.000,00/)).toHaveCount(0);
  expect(await maskedInvestments?.text()).not.toMatch(/2\.000,00/);
  await page.getByRole("button", { name: "Mostrar valores" }).click();
  await expect(
    page.getByRole("button", { name: "Ocultar valores" }),
  ).toBeEnabled();
  const investmentResponse = await page.reload();
  expect(investmentResponse?.headers()["cache-control"]).toContain("no-store");
  await expect(
    page.getByText(/Total parcial com 2 de 3 posições/),
  ).toBeVisible();
  await expect(page.getByText(/R\$\s*2\.000,00/).first()).toBeVisible();
  await page.getByRole("tab", { name: "Carteira" }).click();
  await page.getByRole("button", { name: "Por instituição" }).click();
  await expect(
    page.getByRole("figure", { name: "Por instituição", exact: true }),
  ).toBeVisible();
  const asset = page.getByRole("link", { name: /CDB Aurora/ });
  await asset.focus();
  await expect(asset).toBeFocused();
  await asset.press("Enter");
  await expect(page.getByRole("heading", { name: /CDB Aurora/ })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Remuneração contratada" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Rentabilidade informada" }),
  ).toBeVisible();
  await expect(page.getByText(/105%/)).toBeVisible();
  await expect(
    page
      .getByText("Resultado líquido acumulado")
      .locator("xpath=following-sibling::dd"),
  ).toHaveText("Indisponível");
  await expect(
    page.getByRole("heading", { name: "Aplicação de capital" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Resgate de capital" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Rendimento informado" }),
  ).toBeVisible();
  await page.getByText("Ver registros da posição", { exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /Observação de/ }),
  ).toHaveCount(2);

  const storageState = await page.context().storageState();
  const devices = [
    ["desktop", 1440, 900],
    ["notebook", 1366, 768],
    ["tablet", 768, 1024],
    ["mobile", 390, 844],
    ["compacto", 360, 800],
  ] as const;
  const analysisPaths = [
    ["receitas", "Receitas"],
    ["despesas", "Despesas"],
    ["insights", "Insights"],
    ["saude", "Saúde financeira"],
  ] as const;
  const paths: readonly (readonly [string, string | RegExp])[] = [
    ["dashboard", /^(Bom dia|Boa tarde|Boa noite|Boa madrugada)/],
    ["contas", "Contas"],
    ["transacoes", "Transações"],
    ["transacoes/categorias", "Categorias"],
    ["investimentos", "Investimentos"],
    ["cartoes", "Cartões"],
  ];
  for (const [device, width, height] of devices) {
    for (const theme of ["light", "dark"] as const) {
      const context = await browser.newContext({
        viewport: { width, height },
        colorScheme: theme,
        reducedMotion: "reduce",
        storageState,
      });
      try {
        const screen = await context.newPage();
        const shownPaths: readonly (readonly [string, string | RegExp])[] =
          device === "desktop" || device === "mobile"
            ? [...paths, ...analysisPaths]
            : paths;
        for (const [route, title] of shownPaths) {
          await screen.goto(
            native + (route === "dashboard" ? "/app" : "/app/" + route),
          );
          await expect(
            screen.getByRole(
              "heading",
              title instanceof RegExp
                ? { name: title }
                : { name: title, exact: true },
            ),
          ).toBeVisible();
          await expect(screen.locator("html")).toHaveClass(
            new RegExp("\\b" + theme + "\\b"),
          );
          expect(
            await screen.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          ).toBe(true);
          await screen.evaluate(() => document.fonts.ready);
          await screen.screenshot({
            path: testInfo.outputPath(
              "workspace-financial-" +
                route.replaceAll("/", "-") +
                "-" +
                device +
                "-" +
                theme +
                ".png",
            ),
          });
          if (
            route === "transacoes" &&
            ((device === "desktop" && theme === "light") ||
              (device === "compacto" && theme === "dark"))
          ) {
            await screen
              .getByRole("button", { name: "Revisar em lote" })
              .click();
            const controls = screen.getByRole("group", {
              name: "Revisão em lote",
            });
            await expect(controls).toBeVisible();
            expect(
              await screen.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth,
              ),
            ).toBe(true);
            await controls.scrollIntoViewIfNeeded();
            await screen.screenshot({
              path: testInfo.outputPath(
                `workspace-financial-revisao-lote-${device}-${theme}.png`,
              ),
            });
          }
          if (route === "investimentos") {
            await screen.getByRole("tab", { name: "Carteira" }).click();
            await screen.getByRole("link", { name: /CDB Aurora/ }).click();
            await expect(
              screen.getByRole("heading", { name: /CDB Aurora/ }),
            ).toBeVisible();
            expect(
              await screen.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth,
              ),
            ).toBe(true);
            if (device === "desktop" || device === "mobile") {
              await screen.screenshot({
                path: testInfo.outputPath(
                  `workspace-financial-investimento-${device}-${theme}.png`,
                ),
              });
            }
          }
        }
        if (device === "mobile" && theme === "dark") {
          await screen.goto(native + "/app/cartoes");
          await screen.getByRole("link", { name: /Aurora Platinum/ }).click();
          await screen
            .getByRole("link", { name: /Vence em/ })
            .first()
            .click();
          await expect(
            screen.getByRole("heading", { name: "Fatura", exact: true }),
          ).toBeVisible();
          await screen.screenshot({
            path: testInfo.outputPath(
              "workspace-financial-fatura-mobile-dark.png",
            ),
          });
        }
      } finally {
        await context.close();
      }
    }
  }
});

test("interage com os gráficos, salva preferências e mantém valores fora da análise oculta", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  await initializeDevelopmentOwner(db, authFixture.email, password);
  await seedDevelopmentWorkspace(db, "development");
  await db.experiencePreference.deleteMany({ where: { userId: ownerId } });
  const period = experienceRange({ periodo: "quarter" });
  const bank = await db.account.findFirstOrThrow({
    where: { userId: ownerId, type: "BANK", currency: "BRL" },
    select: { id: true },
  });
  for (const [index, date] of [
    addDays(period.from, 1),
    addDays(period.to, -1),
  ].entries()) {
    await db.transaction.create({
      data: {
        userId: ownerId,
        accountId: bank.id,
        externalId: `experience-chart-debit-${index}`,
        description: "Despesa sintética para validar o gráfico",
        amount: "-41.23",
        currency: "BRL",
        status: "POSTED",
        classification: "EXPENSE",
        movementDate: date,
      },
    });
  }
  await page.goto("/login");
  await page.getByLabel("E-mail", { exact: true }).fill(authFixture.email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.goto("/app?periodo=quarter");
  const totals = await readFinanceDashboard(db, ownerId, period);
  expect(
    totals.flow.months.some(
      ({ income, expense }) => income !== null || expense !== null,
    ),
  ).toBe(true);
  await expect(
    page.getByRole("heading", { name: "Fluxo do período", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Ocultar valores" }),
  ).toBeEnabled();
  const series = page.getByRole("figure", {
    name: "Receitas e despesas por mês",
  });
  const chart = page.getByRole("application", {
    name: "Receitas e despesas por mês",
    exact: true,
  });
  await expect(chart)
    .toBeVisible()
    .catch(async (error) => {
      await page.screenshot({
        fullPage: true,
        path: testInfo.outputPath(
          "workspace-financial-grafico-diagnostico.png",
        ),
      });
      console.log((await page.getByRole("main").ariaSnapshot()).slice(0, 3800));
      throw error;
    });
  await chart.focus();
  await expect(chart).toBeFocused();
  await chart.press("ArrowRight");
  await expect(series.locator(".recharts-default-tooltip")).toBeVisible();
  await series.screenshot({
    path: testInfo.outputPath("workspace-financial-grafico-teclado.png"),
  });
  const toggleSeries = series.getByRole("button", {
    name: "Receitas",
    exact: true,
  });
  await toggleSeries.click();
  await expect(toggleSeries).toHaveAttribute("aria-pressed", "false");

  await page.goto("/app/configuracoes");
  await page.getByRole("button", { name: "Subir Fluxo do período" }).click();
  await page.getByRole("button", { name: "Subir Fluxo do período" }).click();
  await page.getByLabel("Densidade das transações").selectOption("compact");
  await page
    .getByRole("checkbox", { name: "Obrigações registradas" })
    .uncheck();
  await page.getByRole("button", { name: "Salvar preferências" }).click();
  await expect(page.getByText("Preferências salvas.")).toBeVisible();
  await page.goto("/app");
  await expect(
    page.getByRole("main").getByRole("heading", { level: 2 }).first(),
  ).toHaveText("Fluxo do período");
  await expect(
    page.getByRole("link", { name: "Obrigações registradas" }),
  ).toHaveCount(0);
  await page.goto("/app/configuracoes");
  await expect(page.getByLabel("Densidade das transações")).toHaveValue(
    "compact",
  );
  await page.getByRole("button", { name: "Restaurar layout padrão" }).click();
  await page.getByRole("button", { name: "Salvar preferências" }).click();
  await expect(page.getByText("Preferências salvas.")).toBeVisible();

  await page.goto("/app/despesas?periodo=quarter");
  await expect(
    page.getByRole("heading", { name: "Despesas", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("application").first()).toBeVisible();
  await page.getByRole("button", { name: "Ocultar valores" }).click();
  await expect(
    page.getByRole("button", { name: "Mostrar valores" }),
  ).toBeEnabled();
  await expect(page.getByRole("application")).toHaveCount(0);
  await expect(page.getByText(/R\$\s*\d/)).toHaveCount(0);
  await page.getByRole("button", { name: "Mostrar valores" }).click();
  await expect(page.getByRole("application").first()).toBeVisible();

  // Smart Experience 3.0: renomeação amigável de cartão, modal de conexão e paridade do link de pendências
  await page.goto("/app/contas");
  await page.getByRole("button", { name: "Conectar instituição" }).click();
  await expect(
    page.getByRole("heading", { name: "Conectar nova instituição" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Fechar janela de conexão" }).click();

  await page.goto("/app/cartoes");
  await page.getByRole("link", { name: /Aurora Platinum/ }).click();
  await page.getByRole("button", { name: "Renomear cartão" }).click();
  await page.getByLabel("Nome amigável do cartão").fill("Cartão Principal");
  await page.getByRole("button", { name: "Salvar nome" }).click();
  await expect(
    page.getByRole("heading", { name: "Cartão Principal", exact: true }),
  ).toBeVisible();
  await page.goto("/app/cartoes");
  await expect(
    page.getByRole("link", { name: /Cartão Principal/ }),
  ).toBeVisible();
  await page.getByRole("link", { name: /Cartão Principal/ }).click();
  await page.getByRole("button", { name: "Renomear cartão" }).click();
  await page.getByRole("button", { name: "Restaurar nome original" }).click();
  await expect(
    page.getByRole("heading", { name: /Aurora Platinum/ }),
  ).toBeVisible();

  await page.goto(
    `/app/transacoes?from=${period.from.toISOString().slice(0, 10)}&to=${period.to.toISOString().slice(0, 10)}&attention=health`,
  );
  await expect(
    page.getByText(/Lançamentos a esclarecer na Saúde financeira/i),
  ).toBeVisible();

  // Fase 08: Navegação unificada de Inteligência financeira (Insights <-> Saúde financeira)
  await page.goto("/app/insights");
  await expect(
    page.getByRole("navigation", {
      name: "Navegação de Inteligência financeira",
    }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Navegação de Inteligência financeira" })
    .getByRole("link", { name: "Saúde financeira" })
    .click();
  await expect(page).toHaveURL(/\/app\/saude$/);
  await expect(
    page.getByRole("heading", { name: "Saúde financeira", exact: true }),
  ).toBeVisible();

  // Fase 08: Orçamentos, Metas e Relatórios + proteção de privacidade na exportação CSV
  await page.goto("/app/orcamentos");
  await expect(
    page.getByRole("heading", { name: "Orçamentos", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Limite mensal geral (R$)").fill("4200,00");
  await page.getByRole("button", { name: "Salvar orçamento geral" }).click();
  await expect(page.getByText("Orçamento geral salvo.")).toBeVisible();

  await page.goto("/app/metas");
  await expect(
    page.getByRole("heading", { name: "Metas", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Nome da meta").fill("Reserva Sintética");
  await page.getByLabel("Valor objetivo (R$)").fill("12000,00");
  await page.getByRole("button", { name: "Criar meta" }).click();
  await expect(page.getByText("Meta criada com sucesso.")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Reserva Sintética" }),
  ).toBeVisible();

  await page.goto("/app/relatorios");
  await expect(
    page.getByRole("heading", { name: "Relatórios", exact: true }),
  ).toBeVisible();
  const csvOk = await page.request.get(
    "/api/private/reports/csv?secao=monthly",
  );
  expect(csvOk.status()).toBe(200);
  expect(csvOk.headers()["content-type"]).toContain("text/csv");

  // Com ocultação ativa, novos módulos ocultam valores/formulários/metas no servidor e bloqueiam CSV (403)
  await page.getByRole("button", { name: "Ocultar valores" }).click();
  await expect(
    page.getByRole("button", { name: "Mostrar valores" }),
  ).toBeEnabled();
  const csvBlocked = await page.request.get(
    "/api/private/reports/csv?secao=monthly",
  );
  expect(csvBlocked.status()).toBe(403);

  await page.goto("/app/orcamentos");
  await expect(page.getByText("Privacidade ativa")).toBeVisible();
  expect(await page.locator("main").innerText()).not.toContain("4.200");

  await page.goto("/app/metas");
  await expect(page.getByText("Privacidade ativa")).toBeVisible();
  expect(await page.locator("main").innerText()).not.toContain(
    "Reserva Sintética",
  );

  await page.goto("/app/relatorios");
  await expect(page.getByText("Privacidade ativa")).toBeVisible();

  // Fase 09: Assinaturas e Notificações respeitam privacidade server-side
  await page.goto("/app/assinaturas");
  await expect(page.getByText("Privacidade ativa")).toBeVisible();

  await page.goto("/app/notificacoes");
  await expect(
    page.getByRole("heading", { name: "Central de notificações", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Modo de privacidade ativo/i)).toBeVisible();

  await page.getByRole("button", { name: "Mostrar valores" }).click();
  await expect(
    page.getByRole("button", { name: "Ocultar valores" }),
  ).toBeEnabled();

  // Fase 09: Assinaturas, Configurações de automação/PWA e sino de notificações acessíveis
  await page.goto("/app/assinaturas");
  await expect(
    page.getByRole("heading", {
      name: "Assinaturas e recorrências",
      exact: true,
    }),
  ).toBeVisible();

  await page.goto("/app/configuracoes");
  await expect(
    page.getByRole("heading", {
      name: "Sincronização e notificações",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Aplicativo instalável (PWA)" }),
  ).toBeVisible();

  // Fase 08/09: Zero overflow horizontal E visibilidade integral (sem corte por overflow-hidden) dos valores monetários em 320px na Home (incluindo sino de notificações na barra superior)
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/app");
  await expect(
    page.getByRole("heading", {
      name: /^(Bom dia|Boa tarde|Boa noite|Boa madrugada)/,
    }),
  ).toBeVisible();
  // Expande composição por instituição em 320px para validar também os valores internos sem corte
  const instSummary = page.locator(".wealth-hero summary");
  if ((await instSummary.count()) > 0) {
    await instSummary.first().click();
  }
  const wealthCheck = await page.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth > innerWidth;
    const hero = document.querySelector(".wealth-hero");
    if (!hero) return { docOverflow, count: 0, clipped: [] as string[] };
    const heroRect = hero.getBoundingClientRect();
    const amounts = [
      ...hero.querySelectorAll<HTMLElement>("[data-wealth-amount]"),
    ];
    const clipped: string[] = [];
    for (const el of amounts) {
      const r = el.getBoundingClientRect();
      const text = (el.textContent ?? "").trim();
      const overflowsCard =
        r.width === 0 ||
        r.height === 0 ||
        r.left < heroRect.left - 1 ||
        r.right > heroRect.right + 1 ||
        r.right > innerWidth + 1 ||
        el.scrollWidth > el.clientWidth + 1;
      if (overflowsCard) {
        clipped.push(
          `${text} (r=${Math.round(r.right)}, hero=${Math.round(heroRect.right)}, sw=${el.scrollWidth}, cw=${el.clientWidth})`,
        );
      }
    }
    return { docOverflow, count: amounts.length, clipped };
  });
  expect(wealthCheck.docOverflow).toBe(false);
  expect(wealthCheck.count).toBeGreaterThan(0);
  expect(wealthCheck.clipped).toEqual([]);

  // Fase 10/11: Zero overflow horizontal em 320, 360, 375, 390, 393, 414 e 430 px (Home, Cartões, Configurações e Nance AI) + Assistente flutuante
  for (const width of [320, 360, 375, 390, 393, 414, 430] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/app");
    await expect(
      page.getByRole("heading", {
        name: /^(Bom dia|Boa tarde|Boa noite|Boa madrugada)/,
      }),
    ).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);

    if (width === 390) {
      // Valida assistente flutuante sem chamada automática externa
      await page
        .getByRole("button", { name: "Abrir assistente Nance AI" })
        .click();
      await expect(
        page.getByRole("dialog", { name: "Assistente rápido do Nance" }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Fechar assistente rápido do Nance" })
        .click();
    }

    await page.goto("/app/configuracoes");
    await expect(
      page.getByRole("heading", { name: "Sincronização e notificações" }),
    ).toBeVisible();
    if (width === 360) {
      await expect(page.getByText("Tipos de alertas")).toBeVisible();
      await expect(page.getByText("Preferências de entrega")).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Dispositivos autorizados" }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Nance AI e privacidade" }),
      ).toBeVisible();
    }
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);

    await page.goto("/app/nance");
    await expect(
      page.getByRole("heading", { name: "Nance AI", exact: true }),
    ).toBeVisible();
    if (width === 360) {
      await expect(
        page.getByRole("navigation", {
          name: "Navegação de Inteligência financeira",
        }),
      ).toBeVisible();
      await expect(
        page.getByText("Quanto eu gastei com alimentação este mês?"),
      ).toBeVisible();
    }
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);

    if (width === 320 || width === 360 || width === 390 || width === 430) {
      await page.goto("/app/investimentos");
      await expect(
        page.getByRole("heading", { name: "Investimentos", exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
  }

  // Fase 13: Validação de switches em Configurações mobile (320px sem cortes), Nance desktop hover e capturas visuais
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/app/configuracoes#dashboard");
  await expect(
    page.getByRole("heading", { name: "Personalização do dashboard" }),
  ).toBeVisible();
  const switchesCheck = await page.evaluate(() => {
    const inputs = Array.from(
      document.querySelectorAll('#dashboard input[type="checkbox"]'),
    );
    const clipped = inputs
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.right > window.innerWidth + 1 || r.left < -1).length;
    return {
      count: inputs.length,
      clipped,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  expect(switchesCheck.count).toBeGreaterThan(0);
  expect(switchesCheck.clipped).toBe(0);
  expect(switchesCheck.overflow).toBe(false);

  // Capturas mobile (390x844) nos temas Escuro e AMOLED com prefixo workspace-* para o artefato CI
  await page.setViewportSize({ width: 390, height: 844 });
  for (const themeChoice of ["dark", "amoled"] as const) {
    await page.goto("/app/configuracoes");
    await page.getByRole("radio", { name: /Escuro/ }).check({ force: true });
    const amoledBtn = page.getByRole("switch", {
      name: "Preto puro",
    });
    const isChecked = (await amoledBtn.getAttribute("aria-checked")) === "true";
    if ((themeChoice === "amoled") !== isChecked) {
      await amoledBtn.click();
    }
    await page.getByRole("button", { name: "Salvar preferências" }).click();
    await expect(page.getByText("Preferências salvas.")).toBeVisible();
    await expect(page.locator("html")).toHaveClass(
      themeChoice === "dark" ? /\bdark\b/ : /\bamoled\b/,
    );
    if (themeChoice === "dark") {
      await page.screenshot({
        path: testInfo.outputPath("workspace-phase13-config-mobile-dark.png"),
        fullPage: true,
      });
    } else {
      await page.screenshot({
        path: testInfo.outputPath("workspace-phase13-config-mobile-amoled.png"),
      });
    }
    await page.goto("/app");
    await expect(
      page.getByRole("heading", {
        name: /^(Bom dia|Boa tarde|Boa noite|Boa madrugada)/,
      }),
    ).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath(
        `workspace-phase13-home-mobile-${themeChoice}.png`,
      ),
    });
  }

  // Sequência desktop (1440x900) mostrando o acionador Nance em repouso vs expandido no hover
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app");
  const desktopNance = page.locator("[data-nance-desktop-trigger]");
  await expect(desktopNance).toBeVisible();
  await expect(desktopNance).toHaveAttribute("data-expanded", "false");
  await page.screenshot({
    path: testInfo.outputPath("workspace-phase13-nance-desktop-idle.png"),
  });
  await desktopNance.hover();
  await expect(desktopNance).toHaveAttribute("data-expanded", "true");
  await page.waitForTimeout(320);
  await page.screenshot({
    path: testInfo.outputPath("workspace-phase13-nance-desktop-hover.png"),
  });

  // Fase 14: Massa sintética isolada com 7 meses de histórico (aportes, resgate, ganho positivo,
  // perda negativa, lacuna de 1 mês sem dados e mês atual parcial) no banco descartável de testes
  const synthToday = currentBrazilianDay();
  const synthY = synthToday.getUTCFullYear();
  const synthM = synthToday.getUTCMonth() + 1;
  const synthD = synthToday.getUTCDate();
  const synthMonthEnd = (monthsAgo: number) =>
    new Date(Date.UTC(synthY, synthM - monthsAgo, 0));
  const synthMonthDay = (monthsAgo: number, day: number) =>
    new Date(Date.UTC(synthY, synthM - 1 - monthsAgo, day));
  const synthCatalogToken = "00000000-0000-4000-8000-000000000014";
  const synthCohort = "phase14-synthetic-6m-cohort";

  const synthConnection = await db.bankConnection.create({
    data: {
      userId: ownerId,
      source: "FIXTURE",
      externalId: "phase14-synthetic-investments-6m",
      institution: "Corretora Síntese · Homologação",
      displayName: "Corretora Síntese · Homologação",
      availability: "AVAILABLE",
      lastSuccessfulSyncAt: synthToday,
    },
  });

  await db.syncCheckpoint.create({
    data: {
      userId: ownerId,
      connectionId: synthConnection.id,
      step: "INVESTMENTS",
      scope: "",
      availability: "AVAILABLE",
      catalogToken: synthCatalogToken,
      lastSuccessAt: synthToday,
    },
  });

  const [invSelic, invCdb, invFundo, invFii, invEtfUsd] = await Promise.all([
    db.investment.create({
      data: {
        userId: ownerId,
        connectionId: synthConnection.id,
        externalId: "p14-tesouro-selic",
        catalogToken: synthCatalogToken,
        type: "FIXED_INCOME",
        subtype: "TREASURY",
        name: "Tesouro Selic 2029",
        status: "ACTIVE",
        availability: "AVAILABLE",
        currency: "BRL",
        balance: "14200.00",
        amountOriginal: "12000.00",
        amountProfit: "1450.00",
        amountWithdrawal: "14200.00",
        liquidityCondition: "IMMEDIATE",
        purchaseDate: synthMonthDay(8, 10),
        positionDate: synthToday,
        dueDate: new Date(Date.UTC(synthY + 3, 2, 1)),
      },
    }),
    db.investment.create({
      data: {
        userId: ownerId,
        connectionId: synthConnection.id,
        externalId: "p14-cdb-112",
        catalogToken: synthCatalogToken,
        type: "FIXED_INCOME",
        subtype: "CDB",
        name: "CDB Liquidez 112% CDI",
        status: "ACTIVE",
        availability: "AVAILABLE",
        currency: "BRL",
        balance: "8600.00",
        amountOriginal: "8000.00",
        amountWithdrawal: "8600.00",
        purchaseDate: synthMonthDay(7, 15),
        positionDate: synthToday,
        dueDate: new Date(Date.UTC(synthY, synthM + 7, 15)),
      },
    }),
    db.investment.create({
      data: {
        userId: ownerId,
        connectionId: synthConnection.id,
        externalId: "p14-fundo-macro",
        catalogToken: synthCatalogToken,
        type: "MUTUAL_FUND",
        subtype: "MULTIMARKET",
        name: "Fundo Multimercado Macro",
        status: "ACTIVE",
        availability: "AVAILABLE",
        currency: "BRL",
        balance: "5850.00",
        amountOriginal: "5500.00",
        observedTwelveMonthRate: "14.20",
        positionDate: synthToday,
      },
    }),
    db.investment.create({
      data: {
        userId: ownerId,
        connectionId: synthConnection.id,
        externalId: "p14-fii-log",
        catalogToken: synthCatalogToken,
        type: "EQUITY",
        subtype: "REAL_ESTATE_FUND",
        name: "FII Logística Brasil",
        status: "ACTIVE",
        availability: "AVAILABLE",
        currency: "BRL",
        balance: "3800.00",
        amountOriginal: "4000.00",
        amountProfit: "-200.00",
        liquidityCondition: "AT_MATURITY",
        positionDate: synthToday,
        dueDate: addDays(synthToday, 60),
      },
    }),
    db.investment.create({
      data: {
        userId: ownerId,
        connectionId: synthConnection.id,
        externalId: "p14-etf-usd",
        catalogToken: synthCatalogToken,
        type: "ETF",
        subtype: "ETF",
        name: "ETF Global USD",
        status: "ACTIVE",
        availability: "AVAILABLE",
        currency: "USD",
        balance: "620.00",
        positionDate: synthToday,
      },
    }),
  ]);

  await db.syncCheckpoint.createMany({
    data: [invSelic, invCdb, invFundo, invFii, invEtfUsd].map((inv) => ({
      userId: ownerId,
      connectionId: synthConnection.id,
      step: "INVESTMENT_TRANSACTIONS" as const,
      scope: inv.id,
      availability: "AVAILABLE" as const,
      throughDate: synthToday,
      lastSuccessAt: synthToday,
    })),
  });

  // Movimentações ao longo da janela (aportes, resgate e proventos)
  await db.investmentTransaction.createMany({
    data: [
      {
        userId: ownerId,
        investmentId: invSelic.id,
        externalId: "p14-mov-1",
        movementDate: synthMonthDay(6, 10),
        originalType: "BUY",
        movementType: "BUY",
        currency: "BRL",
        amount: "2500.00",
        netAmount: "2500.00",
      },
      {
        userId: ownerId,
        investmentId: invFundo.id,
        externalId: "p14-mov-2",
        movementDate: synthMonthDay(5, 18),
        originalType: "SELL",
        movementType: "SELL",
        currency: "BRL",
        amount: "1200.00",
        netAmount: "1200.00",
      },
      {
        userId: ownerId,
        investmentId: invSelic.id,
        externalId: "p14-mov-3",
        movementDate: synthMonthDay(4, 15),
        originalType: "BUY",
        movementType: "BUY",
        currency: "BRL",
        amount: "1800.00",
        netAmount: "1800.00",
      },
      {
        userId: ownerId,
        investmentId: invFundo.id,
        externalId: "p14-mov-4",
        movementDate: synthMonthDay(2, 12),
        originalType: "BUY",
        movementType: "BUY",
        currency: "BRL",
        amount: "1400.00",
        netAmount: "1400.00",
      },
      {
        userId: ownerId,
        investmentId: invSelic.id,
        externalId: "p14-mov-5",
        movementDate: synthMonthDay(1, 5),
        originalType: "BUY",
        movementType: "BUY",
        currency: "BRL",
        amount: "1500.00",
        netAmount: "1500.00",
      },
      {
        userId: ownerId,
        investmentId: invFii.id,
        externalId: "p14-mov-6",
        movementDate: synthMonthDay(1, 20),
        originalType: "DIVIDEND",
        movementType: "DIVIDEND",
        currency: "BRL",
        amount: "180.00",
        netAmount: "180.00",
      },
      ...(synthD >= 2
        ? [
            {
              userId: ownerId,
              investmentId: invSelic.id,
              externalId: "p14-mov-7",
              movementDate: synthMonthDay(0, Math.min(2, synthD - 1)),
              originalType: "BUY",
              movementType: "BUY",
              currency: "BRL",
              amount: "2100.00",
              netAmount: "2100.00",
            },
          ]
        : []),
    ],
  });

  // 7 meses de snapshots patrimoniais com lacuna intencional em m-3 (sem observações)
  const synthObservations: { observedOn: Date; value: string }[] = [
    { observedOn: synthMonthEnd(7), value: "22000.00" },
    { observedOn: synthMonthEnd(6), value: "24850.00" }, // +350 fechado
    { observedOn: synthMonthEnd(5), value: "23180.00" }, // -470 fechado negativo
    { observedOn: synthMonthEnd(4), value: "25490.00" }, // +510 fechado
    // m-3 omitido intencionalmente (lacuna)
    { observedOn: synthMonthDay(2, 1), value: "26100.00" }, // início de m-2 (sem absorver m-3)
    { observedOn: synthMonthEnd(2), value: "27920.00" }, // +420 fechado intra-mês
    { observedOn: synthMonthEnd(1), value: "30050.00" }, // +810 fechado (inclui dividendos)
    ...(synthD >= 2 ? [{ observedOn: synthToday, value: "32450.00" }] : []),
  ];

  await db.dashboardCatalogObservation.createMany({
    data: synthObservations.map(({ observedOn, value }) => ({
      userId: ownerId,
      connectionId: synthConnection.id,
      step: "INVESTMENTS" as const,
      observedOn,
      cohort: synthCohort,
      value,
    })),
  });

  const synthUrl = `/app/investimentos?institution=${synthConnection.id}`;

  // Fase 14.2: Validação do período universal, gráficos corrigidos (tooltips legíveis sem fundo branco/borda de toque)
  // e capturas mobile/desktop com tooltips efetivamente abertos em Preto puro, Escuro e Claro
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(synthUrl);
  await expect(
    page.getByRole("heading", { name: "Investimentos", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Aportes líquidos", { exact: true }),
  ).toBeVisible();
  // Botão de ocultar/comparar base + aportes foi removido e legenda fixa está visível
  await expect(
    page.getByRole("button", { name: /base \+ aportes/i }),
  ).toHaveCount(0);
  await expect(
    page.getByLabel("Legenda da evolução patrimonial"),
  ).toBeVisible();
  await expect(
    page.getByRole("figure", { name: "Ganhos e perdas por mês" }),
  ).toBeVisible();
  await expect(page.getByText(/Sem dados em/)).toBeVisible();

  // Tooltip aberto na Evolução patrimonial (Desktop · Preto puro / amoled ativo)
  const evoFigure = page.getByRole("figure", { name: "Evolução patrimonial" });
  await evoFigure.scrollIntoViewIfNeeded();
  const evoBox = await evoFigure.boundingBox();
  expect(evoBox).not.toBeNull();
  await page.mouse.move(
    evoBox!.x + evoBox!.width * 0.65,
    evoBox!.y + evoBox!.height * 0.45,
  );
  const evoTooltip = evoFigure.locator(".recharts-tooltip-wrapper");
  await expect(evoTooltip).toBeVisible();
  const evoTooltipColor = await evoTooltip
    .locator(".recharts-tooltip-item")
    .first()
    .evaluate((el) => getComputedStyle(el).color);
  // No tema Preto puro/Escuro o texto do tooltip jamais pode ser preto (rgb(0, 0, 0))
  expect(evoTooltipColor).not.toBe("rgb(0, 0, 0)");
  await page.screenshot({
    path: testInfo.outputPath(
      "workspace-phase14-2-desktop-tooltip-evolution-amoled.png",
    ),
  });

  // Alterna para tema Escuro (sem AMOLED) e captura BarChart com tooltip aberto + período 3 meses
  await page.goto("/app/configuracoes");
  await page.getByRole("radio", { name: /Escuro/ }).check({ force: true });
  const amoledOffBtn = page.getByRole("switch", { name: "Preto puro" });
  if ((await amoledOffBtn.getAttribute("aria-checked")) === "true") {
    await amoledOffBtn.click();
  }
  await page.getByRole("button", { name: "Salvar preferências" }).click();
  await expect(page.getByText("Preferências salvas.")).toBeVisible();

  await page.goto(synthUrl);
  const barFigure = page.getByRole("figure", {
    name: "Ganhos e perdas por mês",
  });
  await barFigure.scrollIntoViewIfNeeded();
  const targetBar = barFigure.locator(".recharts-bar-rectangle").nth(1);
  await expect(targetBar).toBeVisible();
  const targetBarBox = await targetBar.boundingBox();
  expect(targetBarBox).not.toBeNull();
  await page.mouse.move(
    targetBarBox!.x + targetBarBox!.width / 2,
    targetBarBox!.y + targetBarBox!.height / 2,
  );
  const barTooltip = barFigure.locator(".recharts-tooltip-wrapper");
  await expect(barTooltip).toBeVisible();
  const barTooltipColor = await barTooltip
    .locator(".recharts-tooltip-item")
    .first()
    .evaluate((el) => getComputedStyle(el).color);
  expect(barTooltipColor).not.toBe("rgb(0, 0, 0)");
  await page.screenshot({
    path: testInfo.outputPath(
      "workspace-phase14-2-desktop-tooltip-bars-dark.png",
    ),
  });

  // Valida período universal "3 meses" sincronizado no topo
  await page.getByRole("link", { name: "3 meses", exact: true }).click();
  await expect(page).toHaveURL(/periodo=3m/);
  await expect(
    page.getByText("Aportes líquidos", { exact: true }),
  ).toBeVisible();
  await page.waitForTimeout(250);
  await page.screenshot({
    path: testInfo.outputPath("workspace-phase14-2-desktop-period-3m-dark.png"),
  });

  // Valida período personalizado preservando filtro de instituição
  await page.getByRole("button", { name: "Período personalizado" }).click();
  await expect(page.getByLabel("Data inicial")).toBeVisible();
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect(page).toHaveURL(
    /inicio=\d{4}-\d{2}-\d{2}&fim=\d{4}-\d{2}-\d{2}/,
  );
  await expect(
    page.getByText("Personalizado", { exact: true }).first(),
  ).toBeVisible();

  // Valida Mobile (390x844) em Escuro com período "Mês anterior" (visão intuitiva de 1 mês)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("link", { name: "Mês anterior", exact: true }).click();
  await expect(page).toHaveURL(/periodo=prev_month/);
  await expect(page.getByText("Mês fechado", { exact: true })).toBeVisible();
  await expect(
    page.getByText(/Apenas 1 mês disponível neste recorte/),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath(
      "workspace-phase14-2-mobile-single-month-dark.png",
    ),
    fullPage: true,
  });

  // Volta para Preto puro (amoled) e valida toque no BarChart mobile (390x844):
  // tooltip legível dentro da viewport, sem overflow e sem borda azul de foco ao clique
  await page.goto("/app/configuracoes");
  await page.getByRole("radio", { name: /Escuro/ }).check({ force: true });
  const amoledOnBtn = page.getByRole("switch", { name: "Preto puro" });
  if ((await amoledOnBtn.getAttribute("aria-checked")) !== "true") {
    await amoledOnBtn.click();
  }
  await page.getByRole("button", { name: "Salvar preferências" }).click();
  await expect(page.getByText("Preferências salvas.")).toBeVisible();

  await page.goto(synthUrl);
  const mobileBarFig = page.getByRole("figure", {
    name: "Ganhos e perdas por mês",
  });
  await mobileBarFig.scrollIntoViewIfNeeded();
  const mobileTargetBar = mobileBarFig
    .locator(".recharts-bar-rectangle")
    .nth(4);
  await expect(mobileTargetBar).toBeVisible();
  const mobileBarBox = await mobileTargetBar.boundingBox();
  expect(mobileBarBox).not.toBeNull();
  await page.mouse.click(
    mobileBarBox!.x + mobileBarBox!.width / 2,
    mobileBarBox!.y + mobileBarBox!.height / 2,
  );
  const mobileBarTooltip = mobileBarFig.locator(".recharts-tooltip-wrapper");
  await expect(mobileBarTooltip).toBeVisible();
  const mobileTooltipRect = await mobileBarTooltip.boundingBox();
  expect(mobileTooltipRect).not.toBeNull();
  expect(mobileTooltipRect!.x).toBeGreaterThanOrEqual(0);
  expect(mobileTooltipRect!.x + mobileTooltipRect!.width).toBeLessThanOrEqual(
    391,
  );
  const mobileBarTooltipColor = await mobileBarTooltip
    .locator(".recharts-tooltip-item")
    .first()
    .evaluate((el) => getComputedStyle(el).color);
  expect(mobileBarTooltipColor).not.toBe("rgb(0, 0, 0)");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath(
      "workspace-phase14-2-mobile-tooltip-bars-amoled.png",
    ),
  });

  // Valida tema Claro com tooltip aberto na Carteira (Donut) no desktop
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app/configuracoes");
  await page.getByRole("radio", { name: /Claro/ }).check({ force: true });
  await page.getByRole("button", { name: "Salvar preferências" }).click();
  await expect(page.getByText("Preferências salvas.")).toBeVisible();

  await page.goto(synthUrl);
  await page.getByRole("tab", { name: "Carteira" }).click();
  await expect(page.getByText("Acumulado · instituição").first()).toBeVisible();
  const donutFig = page.getByRole("figure", { name: "Por classe" });
  await expect(
    donutFig.locator(".recharts-pie-sector path").first(),
  ).toBeVisible();
  const donutBox = await donutFig.boundingBox();
  expect(donutBox).not.toBeNull();
  const donutCx = donutBox!.x + donutBox!.width / 2;
  const donutCy = donutBox!.y + donutBox!.height / 2;
  const donutRingR = Math.min(donutBox!.width, donutBox!.height) * 0.36;
  await page.mouse.move(donutCx, donutCy - donutRingR);
  await expect(donutFig.locator(".recharts-tooltip-wrapper")).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath(
      "workspace-phase14-2-desktop-tooltip-donut-light.png",
    ),
  });

  // Restaura tema escuro/amoled para manter consistência de estado final
  await page.goto("/app/configuracoes");
  await page.getByRole("radio", { name: /Sistema/ }).check({ force: true });
  await page.getByRole("button", { name: "Salvar preferências" }).click();
  await expect(page.getByText("Preferências salvas.")).toBeVisible();

  // === Fase 15: Saudação personalizada, PeriodToolbar unificado e galeria comparativa ===
  // 1. Nome de exibição na conta -> saudação dinâmica em /app (e fallback genérico ao limpar)
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app/configuracoes#perfil");
  const nameInput = page.getByLabel("Nome de exibição");
  await expect(nameInput).toBeVisible();
  await nameInput.fill("Marina");
  await page.getByRole("button", { name: "Salvar nome" }).click();
  await expect(page.getByText("Nome de exibição atualizado.")).toBeVisible();

  await page.goto("/app");
  await expect(
    page.getByRole("heading", {
      name: /^(Bom dia|Boa tarde|Boa noite|Boa madrugada), Marina!$/,
    }),
  ).toBeVisible();
  // Menu lateral continua usando "Visão geral"
  await expect(
    page.getByRole("link", { name: "Visão geral", exact: true }).first(),
  ).toBeVisible();

  // 2. Valida correção do bug de submit personalizado no PeriodToolbar na Home
  await page.getByRole("button", { name: "Período personalizado" }).click();
  await expect(page.getByLabel("Data inicial")).toBeVisible();
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect(page).toHaveURL(
    /\/app\?inicio=\d{4}-\d{2}-\d{2}&fim=\d{4}-\d{2}-\d{2}/,
  );

  // 3. Valida PeriodToolbar no topo do Extrato preservando filtros complementares
  await page.goto("/app/transacoes?q=Mercado&classification=EXPENSE");
  await expect(
    page.getByRole("navigation", { name: "Período do extrato" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Período personalizado" }).click();
  await expect(page.getByLabel("Data inicial")).toBeVisible();
  await page.getByRole("button", { name: "Aplicar", exact: true }).click();
  await expect(page).toHaveURL(/q=Mercado/);
  await expect(page).toHaveURL(/classification=EXPENSE/);
  await expect(page).toHaveURL(/from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}/);

  // 4. Galeria visual comparativa (Desktop Escuro + Mobile Escuro) das principais abas
  await page.goto("/app/configuracoes");
  await page.getByRole("radio", { name: /Escuro/ }).check({ force: true });
  await page.getByRole("button", { name: "Salvar preferências" }).click();
  await expect(page.getByText("Preferências salvas.")).toBeVisible();

  const phase15Routes = [
    ["home", "/app"],
    ["extrato", "/app/transacoes"],
    ["contas", "/app/contas"],
    ["cartoes", "/app/cartoes"],
    ["investimentos", synthUrl],
    ["orcamentos", "/app/orcamentos"],
    ["metas", "/app/metas"],
    ["inteligencia", "/app/saude"],
    ["configuracoes", "/app/configuracoes"],
  ] as const;

  for (const [slug, routeUrl] of phase15Routes) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(routeUrl);
    await page.waitForTimeout(200);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`workspace-phase15-${slug}-desktop-dark.png`),
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`workspace-phase15-${slug}-mobile-dark.png`),
    });
  }

  // === Fase 15.1: Reconstrução histórica estimada de CDBs (opt-in, separada dos observados) ===
  const p151Conn = await db.bankConnection.create({
    data: {
      userId: ownerId,
      externalId: `p15-1-cdb-${Date.now()}`,
      source: "FIXTURE",
      institution: "Banco CDB Retrospectivo",
      displayName: "Banco CDB · Homologação 15.1",
      availability: "AVAILABLE",
    },
  });
  const p151Token = randomUUID();
  const computeSynthCdbNet = (
    principalStr: string,
    purchase: Date,
    valuation: Date,
    ratePct: number,
  ) => {
    const mult = new Decimal(ratePct).div(100);
    const rate = new Decimal("0.0005").times(mult);
    let gross = new Decimal(principalStr);
    const cur = new Date(purchase.getTime());
    while (cur < valuation) {
      const dow = cur.getUTCDay();
      if (dow !== 0 && dow !== 6) {
        gross = gross.times(new Decimal(1).plus(rate));
      }
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    const held = Math.max(
      0,
      Math.round((valuation.getTime() - purchase.getTime()) / 86_400_000),
    );
    const p = new Decimal(principalStr);
    const gy = Decimal.max(0, gross.minus(p));
    const afterIof = gy.minus(gy.times(brazilianIofRate(held)));
    const net = p.plus(
      afterIof.minus(afterIof.times(brazilianFixedIncomeIrRate(held))),
    );
    return net.toDecimalPlaces(2).toFixed(2);
  };
  // Usa o último dia útil <= synthToday para garantir calibração mesmo em testes de sábado/domingo
  let p151ValDate = new Date(synthToday.getTime());
  while (p151ValDate.getUTCDay() === 0 || p151ValDate.getUTCDay() === 6) {
    p151ValDate = addDays(p151ValDate, -1);
  }
  let p151PrevValDate = addDays(p151ValDate, -1);
  while (
    p151PrevValDate.getUTCDay() === 0 ||
    p151PrevValDate.getUTCDay() === 6
  ) {
    p151PrevValDate = addDays(p151PrevValDate, -1);
  }
  const p151Purchase1 = addDays(p151ValDate, -180);
  const p151Purchase2 = addDays(p151ValDate, -90);
  const p151Bal1Prev = computeSynthCdbNet(
    "12000.00",
    p151Purchase1,
    p151PrevValDate,
    100,
  );
  const p151Bal1 = computeSynthCdbNet(
    "12000.00",
    p151Purchase1,
    p151ValDate,
    100,
  );
  const p151Bal2Prev = computeSynthCdbNet(
    "6000.00",
    p151Purchase2,
    p151PrevValDate,
    110,
  );
  const p151Bal2 = computeSynthCdbNet(
    "6000.00",
    p151Purchase2,
    p151ValDate,
    110,
  );

  await db.syncCheckpoint.create({
    data: {
      userId: ownerId,
      connectionId: p151Conn.id,
      step: "INVESTMENTS",
      scope: "",
      availability: "AVAILABLE",
      catalogToken: p151Token,
      lastSuccessAt: p151ValDate,
    },
  });
  const [p151Inv1, p151Inv2, p151Inv3] = await Promise.all([
    db.investment.create({
      data: {
        userId: ownerId,
        connectionId: p151Conn.id,
        externalId: "p151-cdb-1",
        catalogToken: p151Token,
        type: "FIXED_INCOME",
        subtype: "CDB",
        name: "CDB Liquidez Diária 100% CDI",
        status: "ACTIVE",
        availability: "AVAILABLE",
        currency: "BRL",
        indexer: "CDI",
        contractedRate: "100",
        amountOriginal: "12000.00",
        balance: p151Bal1,
        amountWithdrawal: p151Bal1,
        purchaseDate: p151Purchase1,
        positionDate: p151ValDate,
        dueDate: addDays(p151ValDate, 365),
      },
    }),
    db.investment.create({
      data: {
        userId: ownerId,
        connectionId: p151Conn.id,
        externalId: "p151-cdb-2",
        catalogToken: p151Token,
        type: "FIXED_INCOME",
        subtype: "CDB",
        name: "CDB Pós-fixado 110% CDI",
        status: "ACTIVE",
        availability: "AVAILABLE",
        currency: "BRL",
        indexer: "CDI",
        contractedRate: "110",
        amountOriginal: "6000.00",
        balance: p151Bal2,
        amountWithdrawal: p151Bal2,
        purchaseDate: p151Purchase2,
        positionDate: p151ValDate,
        dueDate: addDays(p151ValDate, 540),
      },
    }),
    db.investment.create({
      data: {
        userId: ownerId,
        connectionId: p151Conn.id,
        externalId: "p151-etf-excluded",
        catalogToken: p151Token,
        type: "EQUITY",
        subtype: "ETF",
        name: "ETF Índice Sintético",
        status: "ACTIVE",
        availability: "AVAILABLE",
        currency: "BRL",
        amountOriginal: "2000.00",
        balance: "2150.00",
        purchaseDate: p151Purchase2,
        positionDate: p151ValDate,
      },
    }),
  ]);
  await db.syncCheckpoint.createMany({
    data: [p151Inv1.id, p151Inv2.id, p151Inv3.id].map((invId) => ({
      userId: ownerId,
      connectionId: p151Conn.id,
      step: "INVESTMENT_TRANSACTIONS" as const,
      scope: invId,
      availability: "AVAILABLE" as const,
      lastSuccessAt: p151ValDate,
      throughDate: p151ValDate,
    })),
  });
  await db.investmentTransaction.createMany({
    data: [
      {
        userId: ownerId,
        investmentId: p151Inv1.id,
        externalId: "p151-buy-1",
        movementDate: p151Purchase1,
        originalType: "BUY",
        movementType: "CREDIT",
        currency: "BRL",
        amount: "12000.00",
        netAmount: "12000.00",
      },
      {
        userId: ownerId,
        investmentId: p151Inv2.id,
        externalId: "p151-buy-2",
        movementDate: p151Purchase2,
        originalType: "BUY",
        movementType: "CREDIT",
        currency: "BRL",
        amount: "6000.00",
        netAmount: "6000.00",
      },
    ],
  });
  await db.investmentSnapshot.createMany({
    data: [
      {
        userId: ownerId,
        investmentId: p151Inv1.id,
        observedOn: p151PrevValDate,
        catalogToken: p151Token,
        currency: "BRL",
        balance: p151Bal1Prev,
        positionDate: p151PrevValDate,
      },
      {
        userId: ownerId,
        investmentId: p151Inv1.id,
        observedOn: p151ValDate,
        catalogToken: p151Token,
        currency: "BRL",
        balance: p151Bal1,
        positionDate: p151ValDate,
      },
      {
        userId: ownerId,
        investmentId: p151Inv2.id,
        observedOn: p151PrevValDate,
        catalogToken: p151Token,
        currency: "BRL",
        balance: p151Bal2Prev,
        positionDate: p151PrevValDate,
      },
      {
        userId: ownerId,
        investmentId: p151Inv2.id,
        observedOn: p151ValDate,
        catalogToken: p151Token,
        currency: "BRL",
        balance: p151Bal2,
        positionDate: p151ValDate,
      },
    ],
  });
  await db.dashboardCatalogObservation.create({
    data: {
      userId: ownerId,
      connectionId: p151Conn.id,
      step: "INVESTMENTS",
      observedOn: p151ValDate,
      cohort: `p151-cohort-${isoDay(p151ValDate)}`,
      value: new Decimal(p151Bal1).plus(p151Bal2).plus("2150.00").toFixed(2),
    },
  });

  const p151Url = `/app/investimentos?institution=${p151Conn.id}`;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(p151Url);
  expect(page.url()).not.toContain("estimativa=1");
  const estToggle = page.getByRole("button", {
    name: /Histórico estimado \(CDB\)/,
  });
  await expect(estToggle).toBeVisible();
  await expect(estToggle).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("Histórico em construção")).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath(
      "workspace-phase15-1-cdb-observed-desktop-dark.png",
    ),
  });

  // Ativa opt-in sob demanda (`?estimativa=1`): calibração multi-snapshot + cobertura parcial sem contaminar KPIs oficiais
  await estToggle.click();
  await page.waitForURL(/estimativa=1/);
  await expect(estToggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Inclui estimativa CDB")).toBeVisible();
  await expect(page.getByText("Estimado · CDB % CDI")).toBeVisible();
  await expect(
    page.getByText(/Cobertura parcial: 2 de 3 posições calibradas/),
  ).toBeVisible();
  await expect(page.getByText(/2 data\(s\) observada\(s\)/)).toBeVisible();
  await expect(page.getByText(/sem referência observada/)).toBeVisible();
  await page.waitForTimeout(250);
  await page.screenshot({
    path: testInfo.outputPath(
      "workspace-phase15-1-cdb-estimated-desktop-dark.png",
    ),
  });

  // Confirma que o filtro universal de período preserva `estimativa=1`
  await page.getByRole("link", { name: "3 meses" }).click();
  await page.waitForURL(/periodo=3m/);
  expect(page.url()).toContain("estimativa=1");
  await expect(page.getByText("Inclui estimativa CDB")).toBeVisible();

  // Confirma que `valuesHidden` interrompe o carregamento e não exibe estimativas mesmo com `?estimativa=1` na URL
  await page.getByRole("button", { name: "Ocultar valores" }).click();
  await expect(
    page.getByRole("button", { name: "Mostrar valores" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      /Mostre os valores no menu superior para visualizar gráficos/,
    ),
  ).toBeVisible();
  await expect(page.getByText("Inclui estimativa CDB")).toHaveCount(0);
  await page.getByRole("button", { name: "Mostrar valores" }).click();
  await expect(
    page.getByRole("button", { name: "Ocultar valores" }),
  ).toBeVisible();
  await expect(page.getByText("Inclui estimativa CDB")).toBeVisible();

  await page.goto(`${p151Url}&estimativa=1`);
  await expect(page.getByText("Inclui estimativa CDB")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath(
      "workspace-phase15-1-cdb-estimated-mobile-dark.png",
    ),
  });

  // Limpa conexão sintética isolada da Fase 15.1
  await db.investmentTransaction.deleteMany({
    where: { investmentId: { in: [p151Inv1.id, p151Inv2.id, p151Inv3.id] } },
  });
  await db.investmentSnapshot.deleteMany({
    where: { investmentId: { in: [p151Inv1.id, p151Inv2.id, p151Inv3.id] } },
  });
  await db.investment.deleteMany({
    where: { connectionId: p151Conn.id },
  });
  await db.dashboardCatalogObservation.deleteMany({
    where: { connectionId: p151Conn.id },
  });
  await db.syncCheckpoint.deleteMany({
    where: { connectionId: p151Conn.id },
  });
  await db.bankConnection.delete({ where: { id: p151Conn.id } });

  // Restaura nome vazio (fallback genérico) e tema Sistema
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app/configuracoes#perfil");
  await page.getByLabel("Nome de exibição").fill("");
  await page.getByRole("button", { name: "Salvar nome" }).click();
  await expect(page.getByText(/Nome removido/)).toBeVisible();
  await page.goto("/app");
  await expect(
    page.getByRole("heading", {
      name: /^(Bom dia|Boa tarde|Boa noite|Boa madrugada)!$/,
    }),
  ).toBeVisible();

  await page.goto("/app/configuracoes");
  await page.getByRole("radio", { name: /Sistema/ }).check({ force: true });
  await page.getByRole("button", { name: "Salvar preferências" }).click();
  await expect(page.getByText("Preferências salvas.")).toBeVisible();

  // Capturas oficiais do Login (desktop claro/escuro e mobile Preto puro) sem seletor de tema nem botão Google desativado
  const anonContext = await page
    .context()
    .browser()!
    .newContext({
      viewport: { width: 1440, height: 900 },
    });
  try {
    const loginPage = await anonContext.newPage();
    await loginPage.emulateMedia({ colorScheme: "light" });
    await loginPage.goto(new URL("/login", page.url()).toString());
    await expect(
      loginPage.getByRole("heading", { name: "Entrar" }),
    ).toBeVisible();
    await expect(
      loginPage.getByRole("group", { name: "Aparência" }),
    ).toHaveCount(0);
    await expect(
      loginPage.getByRole("button", { name: "Continuar com Google" }),
    ).toHaveCount(0);
    await loginPage.screenshot({
      path: testInfo.outputPath("workspace-phase14-login-desktop-light.png"),
    });
    await loginPage.emulateMedia({ colorScheme: "dark" });
    await loginPage.reload();
    await expect(loginPage.locator("html")).toHaveClass(/\bdark\b/);
    await loginPage.screenshot({
      path: testInfo.outputPath("workspace-phase14-login-desktop-dark.png"),
    });
    await loginPage.setViewportSize({ width: 390, height: 844 });
    await loginPage.evaluate(() => {
      window.localStorage.setItem("codefinance-theme", "amoled");
    });
    await loginPage.reload();
    await expect(loginPage.locator("html")).toHaveClass(/\bamoled\b/);
    await loginPage.screenshot({
      path: testInfo.outputPath("workspace-phase14-login-mobile-amoled.png"),
    });
  } finally {
    await anonContext.close();
  }
});
