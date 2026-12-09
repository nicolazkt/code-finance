"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { authRuntime } from "@/server/auth/runtime";

export type LoginState = { message?: string };

export async function startGoogleLogin(): Promise<LoginState> {
  const auth = authRuntime();
  if (!auth)
    return { message: "O acesso ainda não está configurado neste ambiente." };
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
