// Credenciais inteiramente sintéticas. Usadas somente com o PostgreSQL descartável do CI.
export const authFixture = {
  email: "owner@example.test",
  subject: "synthetic-google-owner-subject",
  itemId: "00000000-0000-4000-8000-000000000101",
  origin: "https://codefinance-auth.example.test",
  secret: "synthetic-cookie-encryption-test-only-never-production",
  clientId: "synthetic-codefinance.apps.googleusercontent.com",
  clientSecret: "synthetic-google-client-not-a-credential",
};

export function isolatedPersonalTestUrl(value: string | undefined) {
  const url = value ? new URL(value) : null;
  if (
    !url ||
    url.protocol !== "postgresql:" ||
    url.hostname !== "127.0.0.1" ||
    url.pathname !== "/codefinance_personal_test"
  )
    throw new Error("isolated-personal-test-db-required");
  return url.toString();
}
