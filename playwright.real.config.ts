import { defineConfig, devices } from "@playwright/test"

import { baseURL, bootstrapSecret } from "./src/tests/e2e-real/env.ts"

const url = new URL(baseURL)
const port = url.port || (url.protocol === "https:" ? "443" : "80")

const databaseUrl = process.env.DATABASE_URL
const redisUrl = process.env.REDIS_URL
if (!databaseUrl || !redisUrl) {
  throw new Error(
    "DATABASE_URL and REDIS_URL must be set to run the real-backend E2E suite"
  )
}

export default defineConfig({
  testDir: "./src/tests/e2e-real",
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  timeout: 180_000,
  globalSetup: "./src/tests/e2e-real/global-setup.ts",
  use: {
    baseURL,
    trace: "on",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // The suite drives the real backend; set SKIP_E2E_WEBSERVER to prove it fails
  // when the server is down.
  ...(process.env.SKIP_E2E_WEBSERVER
    ? {}
    : {
        webServer: {
          command: `cd .. && ./target/debug/codasaurus serve --host 127.0.0.1 --port ${port}`,
          env: {
            DATABASE_URL: databaseUrl,
            REDIS_URL: redisUrl,
            PUBLIC_URL: baseURL,
            CODASAURUS_INSECURE_COOKIES: "1",
            CODASAURUS_BOOTSTRAP_SECRET: bootstrapSecret,
            CODASAURUS_LOGIN_RATE_LIMIT: "100",
          },
          url: `${baseURL}/health/ready`,
          reuseExistingServer: false,
          timeout: 180_000,
        },
      }),
})
