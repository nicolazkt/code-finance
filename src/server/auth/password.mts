import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

import { passwordInput } from "../../validation/credentials.mts";

const parameters = { N: 2 ** 17, r: 8, p: 1, maxmem: 160 * 1024 ** 2 };
const prefix = "scrypt$v1$131072$8$1";
const dummy = { salt: randomBytes(16), key: randomBytes(32) };
let derivations = 0;

async function derive(password: string, salt: Buffer) {
  // Each derivation reserves about 128 MiB. Bound this process independently of PostgreSQL.
  if (derivations >= 2) throw new Error("password-verifier-busy");
  derivations++;
  try {
    return await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, salt, 32, parameters, (error, key) => {
        if (error) reject(error);
        else resolve(key);
      });
    });
  } finally {
    derivations--;
  }
}

export async function hashPassword(password: string) {
  if (!passwordInput.safeParse(password).success)
    throw new Error("invalid-password-length");
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return [prefix, salt.toString("base64url"), key.toString("base64url")].join(
    "$",
  );
}

export async function verifyPassword(password: string, stored: string | null) {
  if (!passwordInput.safeParse(password).success) return false;
  const match = stored?.match(
    /^scrypt\$v1\$131072\$8\$1\$([\w-]{22})\$([\w-]{43})$/,
  );
  const expected = match
    ? {
        salt: Buffer.from(match[1], "base64url"),
        key: Buffer.from(match[2], "base64url"),
      }
    : dummy;
  const actual = await derive(password, expected.salt);
  const equal = timingSafeEqual(actual, expected.key);
  return Boolean(match) && equal;
}
