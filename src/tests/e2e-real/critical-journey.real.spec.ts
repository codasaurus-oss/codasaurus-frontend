import { expect, test, type Page } from "@playwright/test"

import { baseURL, ownerEmail, ownerPassword } from "./env.ts"

const sessionCookie = "codasaurus_session"
const origin = new URL(baseURL).origin

function loginResponse(page: Page) {
  return page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/auth/login") &&
      response.request().method() === "POST"
  )
}

test("an owner signs in to the real backend and reaches the dashboard", async ({
  page,
  context,
}) => {
  const calls: string[] = []
  page.on("request", (request) => {
    const url = new URL(request.url())
    if (url.origin === origin) {
      calls.push(`${request.method()} ${url.pathname}`)
    }
  })

  await page.goto("/#/login")
  await expect(page).toHaveURL(/#\/login/)

  await page.getByLabel("Email").fill(ownerEmail)
  await page.getByLabel("Password").fill(ownerPassword)

  const login = loginResponse(page)
  await page.getByRole("button", { name: "Sign in" }).click()
  expect((await login).status()).toBe(200)

  await expect(page).toHaveURL(/#\/app\/dashboard/)
  const cookies = await context.cookies()
  expect(cookies.some((cookie) => cookie.name === sessionCookie)).toBe(true)

  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible()

  const me = await page.request.get("/api/auth/me")
  expect(me.status()).toBe(200)
  const body = (await me.json()) as {
    authenticated: boolean
    user: { email: string }
  }
  expect(body.authenticated).toBe(true)
  expect(body.user.email).toBe(ownerEmail)

  console.log(`REAL_HTTP_CALLS count=${calls.length}`)
  for (const call of calls) {
    console.log(`REAL_HTTP_CALLS ${call}`)
  }
})

test("a wrong password is rejected without a session cookie", async ({
  page,
  context,
}) => {
  await page.goto("/#/login")
  await page.getByLabel("Email").fill(ownerEmail)
  await page.getByLabel("Password").fill(`${ownerPassword}-wrong`)

  const login = loginResponse(page)
  await page.getByRole("button", { name: "Sign in" }).click()
  expect((await login).status()).toBe(401)

  await expect(page.getByRole("alert")).toBeVisible()
  await expect(page.getByText("Sign-in failed")).toBeVisible()
  await expect(page).toHaveURL(/#\/login/)

  const cookies = await context.cookies()
  expect(cookies.some((cookie) => cookie.name === sessionCookie)).toBe(false)
})
