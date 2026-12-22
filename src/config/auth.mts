import { z } from "zod";
import { emailAddress } from "../validation/credentials.mts";

export function parseAllowedEmails(input: string | undefined) {
  if (!input) return null;
  const emails = z.array(emailAddress).min(1).safeParse(input.split(","));
  return emails.success ? new Set(emails.data) : null;
}

const configuredString = z
  .string()
  .min(1)
  .refine((value) => !/[<>\s]/.test(value));
const credentials = z.object({
  AUTH_SECRET: configuredString.refine((value) => value.length >= 32),
  AUTH_URL: z.url(),
});

const googleCredentials = z.object({
  AUTH_GOOGLE_ID: configuredString.regex(
    /^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$/,
  ),
  AUTH_GOOGLE_SECRET: configuredString,
});

type AuthSettings = {
  origin: string;
  secure: boolean;
  environment: "development" | "demo" | "personal";
  allowed: ReadonlySet<string>;
  google: { clientId: string; clientSecret: string } | null;
  secret: string;
};

export function readAuthSettings(
  env: Readonly<Record<string, string | undefined>>,
): AuthSettings | null {
  const environment = env.CODEFINANCE_DB_ENV;
  if (
    environment !== "development" &&
    environment !== "demo" &&
    environment !== "personal"
  )
    return null;
  if (env.VERCEL_ENV === "preview" || env.AUTH_REDIRECT_PROXY_URL) return null;
  if (
    env.VERCEL === "1" &&
    (env.VERCEL_ENV !== "production" || environment !== "personal")
  )
    return null;

  const settings = credentials.safeParse(env);
  const allowed = parseAllowedEmails(env.CODEFINANCE_ALLOWED_EMAILS);
  if (!settings.success || !allowed) return null;
  if (
    env.AUTH_GOOGLE_ENABLED &&
    !["true", "false"].includes(env.AUTH_GOOGLE_ENABLED)
  )
    return null;
  let google: AuthSettings["google"] = null;
  if (env.AUTH_GOOGLE_ENABLED === "true") {
    const parsed = googleCredentials.safeParse(env);
    if (!parsed.success) return null;
    google = {
      clientId: parsed.data.AUTH_GOOGLE_ID,
      clientSecret: parsed.data.AUTH_GOOGLE_SECRET,
    };
  }
  const values = settings.data;
  const url = new URL(values.AUTH_URL);
  if (
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    return null;
  const isLoopback =
    url.hostname === "localhost" || url.hostname === "127.0.0.1";
  // Isolated `demo` environment is restricted exclusively to local loopback hosts
  // so demonstration credentials can never authenticate against remote or production hosts.
  if (environment === "demo" && !isLoopback) return null;

  const secure = url.protocol === "https:";
  if (
    !secure &&
    ((environment !== "development" && environment !== "demo") ||
      url.protocol !== "http:" ||
      !isLoopback)
  )
    return null;
  return {
    origin: url.origin,
    secure,
    environment,
    allowed,
    google,
    secret: values.AUTH_SECRET,
  };
}
