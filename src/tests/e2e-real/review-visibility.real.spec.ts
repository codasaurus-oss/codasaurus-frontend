import { execFileSync } from "node:child_process"

import { expect, test } from "@playwright/test"

import { ownerEmail, ownerPassword } from "./env.ts"

const defaultOrganizationId = "00000000-0000-4000-8000-000000000001"
const suffix = Date.now().toString(36)
const seededRepo = `e2e/review-${suffix}`
const prNumber = Math.floor(Date.now() / 1000) % 1_000_000
const prTitle = `E2E produced review ${suffix}`
const findingFile = "src/e2e/seeded.ts"
const blockingMessage = `E2E blocking finding ${suffix}: hardcoded credential`
const warningMessage = `E2E warning finding ${suffix}: deprecated API call`
const infoMessage = `E2E info finding ${suffix}: style nit`

interface FindingResponse {
  severity: string
  message: string
}

interface FindingsBody {
  review_id: number
  total_findings: number
  findings_by_file: Record<string, FindingResponse[]>
}

// Prerequisite seed only. This writes real rows to the disposable database the
// backend serves; it does not stub /api/**, inject a cookie or bypass auth.
// The severity mix mirrors the bug fixed in SQL: a lexical sort puts `info`
// before `warning`, so two findings alone would not discriminate the fix.
test.beforeAll(() => {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) {
    throw new Error("DATABASE_URL must be set to seed the review visibility journey")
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
      "-At",
      "-c",
      `WITH new_repo AS (
         INSERT INTO repos (organization_id, full_name, owner, name, installation_id, active)
         VALUES ('${defaultOrganizationId}'::uuid, '${seededRepo}', 'e2e', 'review-${suffix}', 0, true)
         RETURNING id
       ), new_review AS (
         INSERT INTO reviews (organization_id, repo_id, pr_number, pr_title, pr_author,
                              pr_head_sha, status, started_at, completed_at)
         SELECT '${defaultOrganizationId}'::uuid, new_repo.id, ${prNumber}, '${prTitle}',
                'e2e-reviewer', 'e2e-head-${suffix}', 'passed',
                NOW() - INTERVAL '2 minutes', NOW()
         FROM new_repo
         RETURNING id
       ), new_findings AS (
         INSERT INTO findings (organization_id, review_id, file_path, severity, detector,
                               rule_id, message, fingerprint, confidence)
         SELECT '${defaultOrganizationId}'::uuid, new_review.id, '${findingFile}',
                s.severity, 'e2e-detector', s.rule_id, s.message, s.fingerprint, s.confidence
         FROM new_review
         CROSS JOIN (VALUES
           ('blocking', 'E2E-BLOCK', '${blockingMessage}', 'e2e-blocking-${suffix}', 90),
           ('warning',  'E2E-WARN',  '${warningMessage}',  'e2e-warning-${suffix}',  60),
           ('info',     'E2E-INFO',  '${infoMessage}',     'e2e-info-${suffix}',     30)
         ) AS s(severity, rule_id, message, fingerprint, confidence)
         RETURNING id
       )
       SELECT id FROM new_review`,
    ],
    { stdio: "pipe" }
  )
})

test("a produced review and its severity-ordered findings are visible through the browser and the real API", async ({
  page,
}) => {
  await page.goto("/#/login")
  await page.getByLabel("Email").fill(ownerEmail)
  await page.getByLabel("Password").fill(ownerPassword)
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page).toHaveURL(/#\/app\/dashboard/)

  // Real navigation: open the collapsed sidebar and follow its Reviews link.
  await page.getByRole("button", { name: "Toggle Sidebar" }).click()
  await page.getByRole("link", { name: "Reviews" }).click()
  await expect(page).toHaveURL(/#\/app\/reviews$/)
  await expect(page.getByRole("heading", { name: "Reviews" })).toBeVisible()

  // The list renders PR number, repository, author and status (reviews.tsx:110-153);
  // the title is rendered on the detail page (review-detail.tsx:194-196).
  // Filter to the seeded repo so a reused DB cannot push the row off page 1.
  await page.getByRole("combobox", { name: "Filter by repository" }).click()
  await page.getByRole("option", { name: seededRepo }).click()
  const row = page.getByRole("row").filter({ hasText: seededRepo })
  const prLink = row.getByRole("link", { name: `#${prNumber}` })
  await expect(row).toBeVisible()
  await expect(row).toContainText(seededRepo)
  await expect(row).toContainText("passed")

  await prLink.click()
  await expect(page).toHaveURL(/#\/app\/reviews\/\d+$/)
  await expect(
    page.getByRole("heading", { name: `#${prNumber} ${prTitle}` })
  ).toBeVisible()

  // findings-by-file.tsx:32-40 maps blocking -> destructive and warning -> warning;
  // status-badge.tsx:22 + badge.tsx:29-48 expose that tone as data-variant on the badge.
  const blockingRow = page.getByRole("row").filter({ hasText: blockingMessage })
  await expect(blockingRow).toBeVisible()
  const blockingBadge = blockingRow.locator(
    '[data-slot="badge"][data-variant="destructive"]'
  )
  await expect(blockingBadge).toHaveCount(1)
  await expect(blockingBadge).toHaveText("blocking")
  const warningRow = page.getByRole("row").filter({ hasText: warningMessage })
  await expect(warningRow).toBeVisible()
  const warningBadge = warningRow.locator('[data-slot="badge"][data-variant="outline"]')
  await expect(warningBadge).toHaveCount(1)
  await expect(warningBadge).toHaveText("warning")
  await expect(warningBadge).toHaveClass(/text-warning/)
  await expect(page.getByText(infoMessage)).toBeVisible()

  const findingsTable = page
    .getByRole("table")
    .filter({ has: page.getByRole("columnheader", { name: "Severity" }) })
  const expectedSeverities = ["blocking", "warning", "info"]
  await expect(findingsTable.locator("tbody tr td:first-child")).toHaveText(
    expectedSeverities
  )

  const reviewId = page.url().match(/\/reviews\/(\d+)$/)?.[1]
  expect(reviewId).toBeTruthy()
  const response = await page.request.get(`/api/reviews/${reviewId}/findings`)
  expect(response.status()).toBe(200)
  const body = (await response.json()) as FindingsBody
  expect(body.total_findings).toBe(3)
  const apiFindings = Object.values(body.findings_by_file).flat()
  expect(apiFindings.map((finding) => finding.severity)).toEqual(expectedSeverities)
  expect(apiFindings.map((finding) => finding.message)).toEqual([
    blockingMessage,
    warningMessage,
    infoMessage,
  ])

  console.log(
    `REAL_REVIEW_JOURNEY review=${reviewId} pr=#${prNumber} page=${expectedSeverities.join(",")} api=${apiFindings.map((f) => f.severity).join(",")}`
  )
})
