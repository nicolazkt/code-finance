import { z } from "zod";

export const emailAddress = z.string().trim().toLowerCase().max(320).email();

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
  AUTH_GOOGLE_ID: configuredString.regex(
    /^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$/,
  ),
  AUTH_GOOGLE_SECRET: configuredString,
  AUTH_URL: z.url(),
});

type AuthSettings = {
  origin: string;
  secure: boolean;
  environment: "development" | "personal";
  allowed: ReadonlySet<string>;
  clientId: string;
  clientSecret: string;
  secret: string;
};

export function readAuthSettings(
  env: Readonly<Record<string, string | undefined>>,
): AuthSettings | null {
  const environment = env.CODEFINANCE_DB_ENV;
  if (environment !== "development" && environment !== "personal") return null;
  if (env.VERCEL_ENV === "preview" || env.AUTH_REDIRECT_PROXY_URL) return null;

  const settings = credentials.safeParse(env);
  const allowed = parseAllowedEmails(env.CODEFINANCE_ALLOWED_EMAILS);
  if (!settings.success || !allowed) return null;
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
  const secure = url.protocol === "https:";
  if (
    !secure &&
    (environment !== "development" ||
      url.protocol !== "http:" ||
      (url.hostname !== "localhost" && url.hostname !== "127.0.0.1"))
  )
    return null;
  return {
    origin: url.origin,
    secure,
    environment,
    allowed,
    clientId: values.AUTH_GOOGLE_ID,
    clientSecret: values.AUTH_GOOGLE_SECRET,
    secret: values.AUTH_SECRET,
  };
}
