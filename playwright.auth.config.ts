import { defineConfig } from "@playwright/test";
import {
  authFixture,
  isolatedPersonalTestUrl,
} from "./tests/fixtures/auth.mts";

const local = "http://127.0.0.1:3101";

export default defineConfig({
  testDir: "./tests/auth-e2e",
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: local },
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 3101",
    url: local,
    env: {
      AUTH_URL: authFixture.origin,
      AUTH_SECRET: authFixture.secret,
      AUTH_GOOGLE_ID: authFixture.clientId,
      AUTH_GOOGLE_SECRET: authFixture.clientSecret,
      CODEFINANCE_ALLOWED_EMAILS: authFixture.email,
      CODEFINANCE_DB_ENV: "personal",
      CODEFINANCE_DB_HOST: "127.0.0.1",
      DATABASE_URL: isolatedPersonalTestUrl(
        process.env.CODEFINANCE_TEST_PERSONAL_DATABASE_URL,
      ),
    },
  },
});
