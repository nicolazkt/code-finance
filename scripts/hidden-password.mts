import { stdin, stdout } from "node:process";
import {
  maxPasswordLength,
  minPasswordLength,
  passwordInput,
} from "../src/validation/credentials.mts";

async function readHidden(prompt: string) {
  if (!stdin.isTTY || !stdout.isTTY)
    throw new Error("interactive-terminal-required");
  stdout.write(prompt);
  return new Promise<string>((resolve, reject) => {
    let value = "";
    function finish(error?: Error) {
      stdin.off("data", read);
      stdin.off("error", finish);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    }
    function read(chunk: string) {
      for (const character of chunk) {
        if (character === "\u0003" || character === "\u0004")
          return finish(new Error("password-entry-cancelled"));
        if (character === "\r" || character === "\n") return finish();
        if (character === "\u007f" || character === "\b") {
          value = [...value].slice(0, -1).join("");
        } else if (!/\p{Cc}/u.test(character)) {
          value += character;
          if (value.length > maxPasswordLength)
            return finish(new Error("invalid-password-length"));
        }
      }
    }
    stdin.setEncoding("utf8");
    stdin.setRawMode(true);
    stdin.on("data", read);
    stdin.once("error", finish);
    stdin.resume();
  });
}

export async function promptForPassword() {
  const password = await readHidden(
    `Nova senha (mínimo de ${minPasswordLength} caracteres): `,
  );
  if (!passwordInput.safeParse(password).success)
    throw new Error("invalid-password-length");
  if (password !== (await readHidden("Confirme a nova senha: ")))
    throw new Error("password-confirmation-mismatch");
  return password;
}
