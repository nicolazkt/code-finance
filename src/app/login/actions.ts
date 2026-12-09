"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { authRuntime } from "@/server/auth/runtime";
import { credentialsInput } from "@/validation/credentials.mts";

export type LoginState = { message?: string };

const invalidCredentials =
  "E-mail ou senha inválidos. Confira os dados e tente novamente.";

export async function signInWithPassword(
  _state: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const auth = authRuntime();
  if (!auth)
    return { message: "O acesso ainda não está configurado neste ambiente." };
  const input = credentialsInput.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!input.success) return { message: invalidCredentials };
  try {
    await auth.signIn("credentials", { ...input.data, redirectTo: "/app" });
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    return { message: invalidCredentials };
  }
  return {};
}

export async function startGoogleLogin(): Promise<LoginState> {
  const auth = authRuntime();
  if (!auth?.settings.google)
    return { message: "O acesso com Google ainda não está disponível." };
  try {
    await auth.signIn("google", { redirectTo: "/app" });
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    return {
      message:
        "Não foi possível iniciar o login com o Google. Tente novamente.",
    };
  }
  return {};
}

export async function leavePrivateArea() {
  const auth = authRuntime();
  if (!auth) redirect("/login");
  await auth.signOut({ redirectTo: "/login" });
}
