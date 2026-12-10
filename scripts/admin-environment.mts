import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { parseEnv } from "node:util";
import { loadLocalEnv } from "../src/config/database.mts";

export function adminEnvironment(
  args: string[],
  { personal = false } = {},
  inherited: Record<string, string | undefined> = process.env,
) {
  let selected: Record<string, string | undefined> | undefined;
  if (args.length === 2 && args[0] === "--env-file") {
    if (!/^\.env\.personal(?:\.[a-z0-9_-]+)?$/i.test(basename(args[1])))
      throw new Error("invalid-personal-env-file");
    try {
      selected = parseEnv(readFileSync(args[1], "utf8"));
    } catch {
      throw new Error("invalid-personal-env-file");
    }
  } else if (args.length === 1 && args[0] === "--use-process-env") {
    selected = inherited;
  } else if (args.length) {
    throw new Error("invalid-admin-options");
  }

  if (inherited.VERCEL_ENV === "preview" || selected?.VERCEL_ENV === "preview")
    throw new Error("wrong-owner-environment");
  if (selected) {
    if (selected.CODEFINANCE_DB_ENV !== "personal")
      throw new Error("wrong-owner-environment");
    return selected;
  }
  if (personal) throw new Error("explicit-personal-environment-required");
  if (inherited.CODEFINANCE_DB_ENV !== "test") loadLocalEnv();
  if (inherited.CODEFINANCE_DB_ENV === "personal")
    throw new Error("explicit-personal-environment-required");
  return inherited;
}
