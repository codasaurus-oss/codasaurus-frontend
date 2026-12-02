import { expect, test, type Page } from "@playwright/test"

const owner = {
  email: "owner@example.com",
  role: "owner",
  auth_provider: "local",
  is_bootstrap: false,
}

const anonymous = { authenticated: false, user: null }
const authenticated = { authenticated: true, user: owner }

const setupComplete = {
  database: true,
  llm: true,
  github: true,
  admin: true,
  complete: true,
  github_install_url: null,
  public_url: "https://codasaurus.example.com",
}

const health = {
  status: "ok",
  db: true,
  data_dir: true,
  ready: true,
  version: "e2e",
  egress_profile: "online",
  offline_mode: false,
  network: { llm: true, registries: true, osv: true },
  note: "",
}

const stats = {
  total_repos: 1,
  total_reviews_today: 1,
  pass_rate: 100,
  total_findings: 0,
  reviews_last_7_days: 1,
  dismissals_last_7_days: 0,
}

const repo = {
  id: 1,
  github_id: 42,
  full_name: "acme/web",
  owner: "acme",
  name: "web",
  default_branch: "main",
  installation_id: 7,
  private: false,
  active: true,
  config_json: null,
  created_at: "2026-11-20T10:00:00Z",
  updated_at: "2026-11-20T10:00:00Z",
}

const review = {
  id: 42,
  repo_id: 1,
  pr_number: 7,
  pr_title: "Harden auth",
  pr_author: "ada",
  pr_base_branch: "main",
  pr_head_branch: "feature",
  pr_head_sha: "abcdef1234567890",
  status: "passed",
  summary_json: null,
  started_at: "2026-11-23T10:00:00Z",
  completed_at: "2026-11-23T10:00:42Z",
  created_at: "2026-11-23T09:59:00Z",
  repo_full_name: "acme/web",
}

type Reply = {
  body: unknown
  status?: number
  headers?: Record<string, string>
}

// Every critical flow drives the real UI against a stubbed backend, so the
// suite needs no database and no running Codasaurus server.
async function mockApi(
  page: Page,
  handler: (method: string, path: string) => Reply | null
) {
  await page.route("**/api/**", async (route) => {
    const request = route.request()
    const reply = handler(request.method(), new URL(request.url()).pathname)
    if (!reply) {
      await route.fulfill({ status: 404, json: { error: "not_found" } })
      return
    }
    await route.fulfill({
      status: reply.status ?? 200,
      ...(reply.status === 204 ? {} : { json: reply.body }),
      headers: reply.headers,
    })
  })
  await page.route("**/health", (route) => route.fulfill({ json: health }))
}

const signInScenarios = [
  {
    complete: true,
    redirectTo: "/#/app/dashboard",
    name: "sign-in stores the session cookie and opens the dashboard",
  },
  {
    complete: false,
    redirectTo: "/#/app/settings",
    name: "an owner can sign in and recover incomplete setup from Settings",
  },
]
for (const { complete, redirectTo, name } of signInScenarios) {
  test(name, async ({ page, context }) => {
    let signedIn = false
    await mockApi(page, (method, path) => {
      // The identity provider is mocked at the redirect the backend would send,
      // so the browser stores the session cookie and reloads the app for real.
      if (path === "/api/auth/github/start" && method === "GET") {
        signedIn = true
        return {
          status: 302,
          body: {},
          headers: {
            location: redirectTo,
            "set-cookie":
              "codasaurus_session=e2e-session; Path=/; HttpOnly; SameSite=Lax",
          },
        }
      }
      if (path === "/api/auth/me") {
        return { body: signedIn ? authenticated : anonymous }
      }
      if (path === "/api/auth/oidc/status") {
        return { body: { github_oauth_enabled: true, enabled: false, provider: "github" } }
      }
      if (path === "/api/setup/status") {
        return { body: { ...setupComplete, complete, github: complete } }
      }
      if (path === "/api/settings") {
        return { body: {} }
      }
      if (path === "/api/stats") {
        return { body: stats }
      }
      return null
    })

    await page.goto(complete ? "/#/login" : "/#/setup")
    if (!complete) {
      await page.getByRole("link", { name: "Sign in" }).click()
    }
    await expect(page).toHaveURL(/#\/login/)

    await page.getByRole("link", { name: "Continue with GitHub" }).click()

    await expect(page).toHaveURL(complete ? /#\/app\/dashboard/ : /#\/app\/settings/)
    if (!complete) {
      await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible()
    }
    const cookie = (await context.cookies()).find(
      (item) => item.name === "codasaurus_session"
    )
    expect(cookie?.value).toBe("e2e-session")
  })
}

test("switching organizations refreshes the workspace navigation", async ({ page }) => {
  let active = "default"
  await mockApi(page, (method, path) => {
    if (path === "/api/auth/me") return { body: authenticated }
    if (path === "/api/setup/status") return { body: setupComplete }
    if (path === "/api/stats") return { body: stats }
    if (path === "/api/organizations") {
      return {
        body: {
          active_organization_id: active,
          instance_workspace: active === "default",
          organizations: [
            { id: "default", slug: "default", name: "Default", role: "owner" },
            { id: "secondary", slug: "secondary", name: "Secondary", role: "owner" },
          ],
        },
      }
    }
    if (path === "/api/organizations/active" && method === "PUT") {
      active = "secondary"
      return { body: { active_organization_id: active } }
    }
    return null
  })
  await page.goto("/#/app/dashboard")
  const picker = page.getByRole("combobox", { name: "Active organization" })
  await expect(picker).toHaveValue("default")
  const switched = page.waitForRequest((request) =>
    request.method() === "PUT" && request.url().endsWith("/api/organizations/active")
  )
  await picker.selectOption("secondary")
  expect((await switched).postDataJSON()).toEqual({ organization_id: "secondary" })
  await expect(picker).toHaveValue("secondary")
  await expect(page.getByRole("link", { name: "Settings", exact: true })).toHaveCount(0)
})

test("an OIDC invitation sends the member to provider sign-in", async ({ page }) => {
  await mockApi(page, (_, path) => {
    if (path === "/api/auth/me") return { body: anonymous }
    if (path === "/api/auth/invite/oidc-token") {
      return { body: {
        email: "invitee@example.com",
        role: "viewer",
        expires_at: "2026-12-01T10:00:00Z",
        email_locked: true,
        requires_oidc: true,
      } }
    }
    return null
  })
  await page.goto("/#/invite/oidc-token")
  await expect(page.getByRole("link", { name: "Continue to sign in" })).toHaveAttribute("href", "/api/auth/oidc/login")
  await expect(page.getByLabel("Password", { exact: true })).toHaveCount(0)
})

test("accepting an invite signs the user in and opens the dashboard", async ({
  page,
  context,
}) => {
  let accepted = false
  await mockApi(page, (method, path) => {
    if (path === "/api/auth/invite/invite-token" && method === "GET") {
      return {
        body: {
          email: "invitee@example.com",
          role: "maintainer",
          expires_at: "2026-12-01T10:00:00Z",
          email_locked: true,
        },
      }
    }
    if (path === "/api/auth/invite/invite-token/accept" && method === "POST") {
      accepted = true
      return {
        body: { user: owner },
        headers: {
          "set-cookie": "codasaurus_session=invite-session; Path=/; HttpOnly",
        },
      }
    }
    if (path === "/api/auth/me") {
      return { body: accepted ? authenticated : anonymous }
    }
    if (path === "/api/setup/status") {
      return { body: setupComplete }
    }
    if (path === "/api/stats") {
      return { body: stats }
    }
    return null
  })

  await page.goto("/#/invite/invite-token")
  await expect(page).toHaveURL(/#\/invite\/invite-token/)
  await expect(page.getByText("Accept your invitation")).toBeVisible()

  await page.getByLabel("Password").fill("a-very-good-password")
  await page.getByRole("button", { name: "Accept invite" }).click()

  await expect(page).toHaveURL(/#\/app\/dashboard/)
  const cookie = (await context.cookies()).find(
    (item) => item.name === "codasaurus_session"
  )
  expect(cookie?.value).toBe("invite-session")
})

test("the setup wizard completes and lands on the completion screen", async ({
  page,
}) => {
  let admin = false
  await mockApi(page, (method, path) => {
    if (path === "/api/setup/status") {
      return {
        body: {
          database: true,
          llm: true,
          github: true,
          admin,
          complete: admin,
          github_install_url: null,
          public_url: "https://codasaurus.example.com",
        },
      }
    }
    if (path === "/api/setup/admin" && method === "POST") {
      admin = true
      return { body: { status: "ok" } }
    }
    if (path === "/api/auth/me") {
      return { body: anonymous }
    }
    return null
  })

  await page.goto("/#/setup")
  await expect(page).toHaveURL(/#\/setup/)
  await expect(page.getByText("First-run setup")).toBeVisible()

  await page.getByLabel("Email").fill("owner@example.com")
  await page.getByRole("textbox", { name: "Password" }).fill("correct-horse-battery")
  await page.getByRole("textbox", { name: "Setup secret" }).fill("bootstrap-secret")
  await page.getByRole("button", { name: "Create owner" }).click()

  await expect(page).toHaveURL(/#\/setup\/complete/)
  await expect(page.getByText("Setup complete")).toBeVisible()
})

test("reviews render with data and fall back to the empty state", async ({
  page,
}) => {
  let hasReviews = true
  await mockApi(page, (_method, path) => {
    if (path === "/api/auth/me") {
      return { body: authenticated }
    }
    if (path === "/api/setup/status") {
      return { body: setupComplete }
    }
    if (path === "/api/repos") {
      return { body: [repo] }
    }
    if (path === "/api/reviews") {
      return {
        body: hasReviews
          ? { reviews: [review], total: 1, total_pages: 1, limit: 20, offset: 0 }
          : { reviews: [], total: 0, total_pages: 0, limit: 20, offset: 0 },
      }
    }
    if (path === "/api/stats") {
      return { body: stats }
    }
    return null
  })

  await page.goto("/#/app/reviews")
  await expect(page).toHaveURL(/#\/app\/reviews/)
  await expect(page.getByRole("link", { name: "#7" })).toBeVisible()
  await expect(page.getByText("acme/web")).toBeVisible()

  hasReviews = false
  await page.reload()
  await expect(page.getByText("No reviews")).toBeVisible()
})

test("the theme choice persists across a reload", async ({ page }) => {
  await mockApi(page, (_method, path) => {
    if (path === "/api/auth/me") {
      return { body: authenticated }
    }
    if (path === "/api/setup/status") {
      return { body: setupComplete }
    }
    if (path === "/api/stats") {
      return { body: stats }
    }
    return null
  })

  await page.goto("/#/app/dashboard")
  await expect(page).toHaveURL(/#\/app\/dashboard/)

  await page.getByRole("button", { name: "Theme" }).click()
  await page.getByRole("menuitemradio", { name: "Dark" }).click()

  await expect(page.locator("html")).toHaveClass(/dark/)
  expect(
    await page.evaluate(() => localStorage.getItem("vite-ui-theme"))
  ).toBe("dark")

  await page.reload()

  await expect(page.locator("html")).toHaveClass(/dark/)
  expect(
    await page.evaluate(() => localStorage.getItem("vite-ui-theme"))
  ).toBe("dark")
})

test("first-review guidance hands off to the published review", async ({ page }) => {
  let published = false
  await mockApi(page, (_method, path) => {
    if (path === "/api/auth/me") return { body: authenticated }
    if (path === "/api/setup/status") return { body: setupComplete }
    if (path === "/api/repos") return { body: [{ ...repo, installation_status: "active" }] }
    if (path === "/api/organizations") {
      return { body: { active_organization_id: "test", instance_workspace: true, organizations: [] } }
    }
    if (path === "/api/stats") {
      return {
        body: {
          ...stats,
          recent_activity: published
            ? [{
                id: review.id, repo: repo.full_name, pr_number: review.pr_number,
                pr_title: review.pr_title, status: review.status, created_at: review.created_at,
              }]
            : [],
        },
      }
    }
    return null
  })

  await page.goto("/#/app/dashboard")
  await expect(page.getByRole("heading", { name: "Run your first review" })).toBeVisible()
  await expect(page.getByRole("link", { name: "View pull requests" })).toHaveAttribute(
    "href", "https://github.com/acme/web/pulls",
  )

  published = true
  await page.reload()
  await expect(page.getByRole("link", { name: "#7 Harden auth" })).toHaveAttribute(
    "href", /\/app\/reviews\/42$/,
  )
  await expect(page.getByRole("heading", { name: "Run your first review" })).toHaveCount(0)
})

test("triage filters recent reviews and links to their evidence", async ({ page }) => {
  const triageReview = {
    id: review.id,
    repo_full_name: repo.full_name,
    pr_number: review.pr_number,
    pr_title: review.pr_title,
    pr_author: review.pr_author,
    status: "failed",
    created_at: review.created_at,
  }
  let githubReads = 0
  let requestedReviewers: string[] = []
  await mockApi(page, (method, path) => {
    if (path === "/api/auth/me") return { body: authenticated }
    if (path === "/api/setup/status") return { body: setupComplete }
    if (path === "/api/repos") return { body: [repo] }
    if (path === "/api/triage") return { body: { reviews: [triageReview], has_more: false } }
    if (path === "/api/triage/42/github") {
      githubReads += 1
      return { body: {
        state: "open",
        draft: false,
        mergeable: false,
        head_sha: "new-head",
        review_matches_head: false,
        requested_reviewers: requestedReviewers,
        can_request_reviewer: true,
      } }
    }
    if (method === "POST" && path === "/api/triage/42/reviewers") {
      requestedReviewers = ["octocat"]
      return { status: 204, body: null }
    }
    return null
  })

  await page.goto("/#/app/triage")
  await expect(page.getByRole("heading", { name: "Triage" })).toBeVisible()
  await expect(page.getByText("Review failed")).toBeVisible()
  await expect(page.getByRole("link", { name: review.pr_title })).toHaveAttribute(
    "href", /\/app\/reviews\/42$/,
  )

  await expect(page.getByRole("link", { name: "Open acme/web pull request #7 on GitHub" })).toHaveAttribute(
    "href", "https://github.com/acme/web/pull/7",
  )

  expect(githubReads).toBe(0)
  await page.getByRole("button", { name: "PR status" }).click()
  const dialog = page.getByRole("dialog", { name: "GitHub PR status" })
  await expect(dialog.getByText("New commits since review")).toBeVisible()
  await expect(dialog.getByText("Reported by GitHub")).toBeVisible()
  await dialog.getByLabel("GitHub username").fill("octocat")
  const reviewerRequest = page.waitForRequest((request) =>
    request.method() === "POST" && new URL(request.url()).pathname === "/api/triage/42/reviewers")
  await dialog.getByRole("button", { name: "Request review" }).click()
  expect((await reviewerRequest).postDataJSON()).toEqual({ login: "octocat", head_sha: "new-head" })
  await expect(dialog.getByText("@octocat")).toBeVisible()
  await expect(dialog.getByRole("status")).toHaveText("Review requested on GitHub.")
  await dialog.getByRole("button", { name: "Close" }).click()

  await page.getByRole("combobox", { name: "Review state" }).click()
  const filtered = page.waitForRequest((request) => {
    const url = new URL(request.url())
    return url.pathname === "/api/triage" && url.searchParams.get("state") === "needs_attention"
  })
  await page.getByRole("option", { name: "Needs attention" }).click()
  await filtered
})
