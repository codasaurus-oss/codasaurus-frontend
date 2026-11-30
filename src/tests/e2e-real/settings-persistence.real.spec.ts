import { expect, test, type Page } from "@playwright/test"

import { ownerEmail, ownerPassword } from "./env.ts"

const settingPath = "/api/settings/max_warnings"

interface SettingsBody {
  max_warnings?: string
}

function loginResponse(page: Page) {
  return page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/auth/login") &&
      response.request().method() === "POST"
  )
}

function putSetting(page: Page) {
  return page.waitForResponse(
    (response) =>
      response.url().endsWith(settingPath) &&
      response.request().method() === "PUT"
  )
}

// Asserts the settings query refetched from the server after save.
function settingsRefresh(page: Page) {
  return page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/settings" &&
      response.request().method() === "GET"
  )
}

async function settingsValue(page: Page) {
  const response = await page.request.get("/api/settings")
  expect(response.status()).toBe(200)
  const body = (await response.json()) as SettingsBody
  return body.max_warnings ?? ""
}

test("max warnings persists through the real backend, rejects invalid input and restores", async ({
  page,
}) => {
  await page.goto("/#/login")
  await expect(page).toHaveURL(/#\/login/)
  await page.getByLabel("Email").fill(ownerEmail)
  await page.getByLabel("Password").fill(ownerPassword)
  const login = loginResponse(page)
  await page.getByRole("button", { name: "Sign in" }).click()
  expect((await login).status()).toBe(200)
  await expect(page).toHaveURL(/#\/app\/dashboard/)

  await page.goto("/#/app/settings")
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible()

  const original = await settingsValue(page)
  const next = original === "7" ? "8" : "7"

  await page.getByRole("tab", { name: "Advanced" }).click()
  const input = page.getByRole("spinbutton", { name: "Max warnings" })
  await expect(input).toHaveValue(original)

  const save = page.getByRole("button", { name: "Save Max warnings" })
  const saved = putSetting(page)
  const refreshed = settingsRefresh(page)
  await input.fill(next)
  await save.click()
  expect((await saved).status()).toBe(200)
  expect((await refreshed).status()).toBe(200)
  await expect(page.getByText("Max warnings saved")).toBeVisible()

  await page.reload()
  await page.getByRole("tab", { name: "Advanced" }).click()
  await expect(
    page.getByRole("spinbutton", { name: "Max warnings" })
  ).toHaveValue(next)
  expect(await settingsValue(page)).toBe(next)

  const rejected = putSetting(page)
  await page.getByRole("spinbutton", { name: "Max warnings" }).fill("-1")
  await save.click()
  expect((await rejected).status()).toBe(400)
  await expect(page.getByRole("alert")).toBeVisible()
  await expect(page.getByText("Something went wrong")).toBeVisible()
  await expect(
    page.getByText("max_warnings must be a non-negative integer")
  ).toBeVisible()
  expect(await settingsValue(page)).toBe(next)

  await page.reload()
  await page.getByRole("tab", { name: "Advanced" }).click()
  await expect(
    page.getByRole("spinbutton", { name: "Max warnings" })
  ).toHaveValue(next)

  const restored = putSetting(page)
  await page.getByRole("spinbutton", { name: "Max warnings" }).fill(original)
  await save.click()
  expect((await restored).status()).toBe(200)
  expect(await settingsValue(page)).toBe(original)

  console.log(
    `REAL_SETTINGS_JOURNEY original=${original || "<unset>"} saved=${next}`
  )
})
