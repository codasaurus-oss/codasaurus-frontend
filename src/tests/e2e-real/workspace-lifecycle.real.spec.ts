import { execFileSync } from "node:child_process"

import { expect, test } from "@playwright/test"

import { baseURL, ownerEmail, ownerPassword } from "./env.ts"

const defaultOrganizationId = "00000000-0000-4000-8000-000000000001"
const suffix = Date.now().toString(36)
const seededRepo = `e2e/tenant-${suffix}`
const secondOrgName = `E2E Second Org ${suffix}`
const secondOrgSlug = `e2e-second-org-${suffix}`

interface Membership {
  id: string
  name: string
}

interface OrganizationsBody {
  active_organization_id: string
  organizations: Membership[]
}

// Prerequisite seed only: one connected repository in the bootstrap workspace.
// No API is stubbed and no auth state is injected; every product action below
// is driven through the real browser against the real backend.
test.beforeAll(() => {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) {
    throw new Error("DATABASE_URL must be set to seed the workspace lifecycle journey")
  }
  const databaseName = new URL(databaseUrl).pathname.slice(1)
  if (databaseName === "codasaurus") {
    throw new Error("the E2E seed must never target the shared codasaurus database")
  }
  execFileSync(
    "psql",
    [
      databaseUrl,
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      `INSERT INTO repos (organization_id, full_name, owner, name, installation_id, active)
       VALUES ('${defaultOrganizationId}'::uuid, '${seededRepo}', 'e2e', 'tenant-${suffix}', 0, true)
       ON CONFLICT (full_name) DO NOTHING`,
    ],
    { stdio: "pipe" }
  )
})

test("an owner creates and switches workspaces through the browser and the data view follows", async ({
  page,
}) => {
  await page.goto("/#/login")
  await expect(page).toHaveURL(/#\/login/)
  await page.getByLabel("Email").fill(ownerEmail)
  await page.getByLabel("Password").fill(ownerPassword)
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page).toHaveURL(/#\/app\/dashboard/)

  const initial = await page.request.get("/api/organizations")
  expect(initial.status()).toBe(200)
  const initialBody = (await initial.json()) as OrganizationsBody
  expect(initialBody.active_organization_id).toBe(defaultOrganizationId)
  const initialName = initialBody.organizations.find(
    (org) => org.id === defaultOrganizationId
  )?.name
  expect(initialName).toBeTruthy()

  // The bootstrap workspace owns the seeded repository.
  await page.goto("/#/app/repos")
  await expect(page.getByRole("heading", { name: "Repositories" })).toBeVisible()
  await expect(page.getByText(seededRepo)).toBeVisible()
  await expect(page.getByText("No repositories yet")).toHaveCount(0)

  // Create a second organization through the real form; the picker auto-switches.
  await page.getByRole("button", { name: "New organization" }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByRole("heading", { name: "Create organization" })).toBeVisible()
  await dialog.getByLabel("Organization name").fill(secondOrgName)
  await dialog.getByLabel("Slug").fill(secondOrgSlug)
  await dialog.getByRole("button", { name: "Create organization" }).click()

  const picker = page.getByLabel("Active organization")
  await expect(picker.locator("option:checked")).toHaveText(secondOrgName)
  await page.waitForLoadState("load")

  const created = await page.request.get("/api/organizations")
  const createdBody = (await created.json()) as OrganizationsBody
  expect(createdBody.active_organization_id).not.toBe(defaultOrganizationId)
  expect(createdBody.organizations.map((org) => org.name)).toContain(secondOrgName)
  const secondOrgId = createdBody.active_organization_id

  // New workspace is a distinct tenant: the same data view is empty.
  await page.goto("/#/app/repos")
  await expect(page.getByRole("heading", { name: "Repositories" })).toBeVisible()
  await expect(page.getByText("No repositories yet")).toBeVisible()
  await expect(page.getByText(seededRepo)).toHaveCount(0)

  // Switch back through the real picker; the original scope returns.
  await picker.selectOption(defaultOrganizationId)
  await expect(picker).toHaveValue(defaultOrganizationId)
  await expect(picker.locator("option:checked")).toHaveText(initialName!)
  await page.waitForLoadState("load")
  expect(secondOrgId).not.toBe(defaultOrganizationId)

  await page.goto("/#/app/repos")
  await expect(page.getByText(seededRepo)).toBeVisible()
  await expect(page.getByText("No repositories yet")).toHaveCount(0)

  const restored = await page.request.get("/api/organizations")
  expect(((await restored.json()) as OrganizationsBody).active_organization_id).toBe(
    defaultOrganizationId
  )
  console.log(`REAL_WORKSPACE_JOURNEY second_org=${secondOrgId} repo=${seededRepo}`)
})
