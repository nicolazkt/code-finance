import { expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/server/auth/password.mts";
import { vercelLoginOrigin } from "@/server/auth/login-attempts.mts";

it("usa salt independente e parâmetros versionados com senha longa", async () => {
  const password = "frase-sintética-com-espaços ".repeat(5);
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  expect(first).toMatch(/^scrypt\$v1\$131072\$8\$1\$/);
  expect(first).not.toBe(second);
  expect(first).not.toContain(password);
  expect(await verifyPassword(password, first)).toBe(true);
  expect(await verifyPassword(password + "!", first)).toBe(false);
  expect(await verifyPassword(password, null)).toBe(false);
  expect(await verifyPassword(password, "bad-hash")).toBe(false);
});

it("limita a entrada antes da derivação e aceita senhas sem regras de composição", async () => {
  await expect(hashPassword("x".repeat(7))).rejects.toThrow(
    "invalid-password-length",
  );
  await expect(hashPassword("🌱".repeat(7))).rejects.toThrow(
    "invalid-password-length",
  );
  await expect(hashPassword("x".repeat(257))).rejects.toThrow(
    "invalid-password-length",
  );
  const password = "🌱".repeat(8);
  expect(await verifyPassword(password, await hashPassword(password))).toBe(
    true,
  );
});

it("só lê a origem validada quando a execução está na Vercel", () => {
  const headers = new Headers({ "x-vercel-forwarded-for": "192.0.2.10" });
  expect(vercelLoginOrigin(headers, false)).toBeNull();
  expect(vercelLoginOrigin(headers, true)).toBe("192.0.2.10");
  headers.set("x-vercel-forwarded-for", "192.0.2.10, 192.0.2.11");
  expect(vercelLoginOrigin(headers, true)).toBeNull();
});
