import { defineConfig } from "@playwright/test";
import {
  authFixture,
  isolatedNativeTestUrl,
  isolatedPersonalTestUrl,
} from "./tests/fixtures/auth.mts";

const local = "http://127.0.0.1:3101";
const native = "http://127.0.0.1:3102";

export default defineConfig({
  testDir: "./tests/auth-e2e",
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: local, actionTimeout: 10000 },
  webServer: [
    {
      command: "npm run start -- --hostname 127.0.0.1 --port 3101",
      url: local,
      env: {
        AUTH_URL: authFixture.origin,
        AUTH_SECRET: authFixture.secret,
        AUTH_GOOGLE_ENABLED: "true",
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
    {
      command: "npm run start -- --hostname 127.0.0.1 --port 3102",
      url: native,
      env: {
        AUTH_URL: native,
        AUTH_SECRET: authFixture.secret,
        AUTH_GOOGLE_ENABLED: "false",
        AUTH_GOOGLE_ID: "",
        AUTH_GOOGLE_SECRET: "",
        CODEFINANCE_ALLOWED_EMAILS: authFixture.email,
        CODEFINANCE_DB_ENV: "development",
        CODEFINANCE_DB_HOST: "127.0.0.1",
        CODEFINANCE_SYNTHETIC_DAILY_CDI_PCT: "0.05",
        DATABASE_URL: isolatedNativeTestUrl(
          process.env.CODEFINANCE_TEST_NATIVE_DATABASE_URL,
        ),
      },
    },
  ],
});
