import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, describe, expect, it, vi } from "vitest"

import { AppShell } from "@/components/layout/app-shell"
import { AuthProvider } from "@/lib/auth/auth-context"
import { ThemeProvider } from "@/lib/theme/theme-provider"
import DashboardRoute from "@/routes/dashboard"

const health = {
  status: "ok",
  db: true,
  data_dir: true,
  ready: true,
  version: "0.4.0",
  egress_profile: "full",
  offline_mode: false,
  network: { llm: true, registries: true, osv: true },
  note: "BYOK LLM and Tier-1 network checks allowed subject to SSRF policy.",
}

const setupStatus = {
  database: true,
  llm: true,
  github: true,
  admin: true,
  complete: true,
  github_install_url: null as string | null,
  public_url: "http://localhost:8000",
}

const stats = {
  total_repos: 3,
  total_reviews_today: 2,
  pass_rate: 84.5,
  total_findings: 12,
  reviews_last_7_days: 5,
  dismissals_last_7_days: 1,
  recent_activity: [
    {
      id: 42,
      repo: "acme/web",
      pr_number: 7,
      pr_title: "Harden auth",
      status: "passed",
      created_at: "2026-11-23T10:00:00Z",
    },
  ],
  trust: {
    dismissals: 1,
    tier1_findings: 12,
    fp_proxy_ratio: 0.083,
    accept_rate: 91.7,
    note: "Proxy metrics.",
  },
  llm: {
    requests: 4,
    prompt_chars: 1000,
    spend_usd_estimate: 0.12,
    spend_usd_last_day: 0.03,
    daily_budget_usd: 5,
    note: "Estimates.",
  },
  analytics: {
    reviews_by_day: [
      { day: "2026-11-22", reviews: 1, findings: 2 },
      { day: "2026-11-23", reviews: 2, findings: 3 },
    ],
    findings_by_detector: [
      { detector: "secrets", concern: "security", count: 3, share_pct: 100 },
    ],
    outcomes_7d: { passed: 2, failed: 1, other: 0 },
  },
}

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  })
}

function stubApi(options: {
  role?: string
  stats?: object
  setup?: object
  health?: object
  healthStatus?: number
  instanceWorkspace?: boolean
  repos?: object[]
}) {
  const fetchMock = vi.fn((input: RequestInfo | URL, _init?: RequestInit) => {
    const url = String(input)
    if (url === "/api/auth/me") {
      return Promise.resolve(
        jsonResponse({
          authenticated: true,
          user: {
            email: `${options.role ?? "owner"}@example.com`,
            role: options.role ?? "owner",
            auth_provider: "local",
            is_bootstrap: false,
          },
        })
      )
    }
    if (url === "/api/organizations") {
      return Promise.resolve(jsonResponse({
        active_organization_id: "test",
        instance_workspace: options.instanceWorkspace ?? true,
        organizations: [],
      }))
    }
    if (url === "/api/repos") {
      return Promise.resolve(jsonResponse(options.repos ?? []))
    }
    if (url === "/api/setup/status") {
      return Promise.resolve(jsonResponse(options.setup ?? setupStatus))
    }
    if (url === "/health") {
      return Promise.resolve(
        jsonResponse(
          options.health ?? health,
          options.healthStatus ? { status: options.healthStatus } : {}
        )
      )
    }
    if (url === "/api/stats") {
      return Promise.resolve(jsonResponse(options.stats ?? stats))
    }
    return Promise.resolve(jsonResponse({ status: "ok", synced: 1 }))
  })
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

function renderDashboard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter>
          <DashboardRoute />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}

function renderShell() {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter>
            <AppShell>
              <div>shell content</div>
            </AppShell>
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("dashboard", () => {
  it("renders an em dash when pass_rate is null", async () => {
    stubApi({ stats: { ...stats, pass_rate: null } })
    renderDashboard()

    const label = await screen.findByText("Pass rate")
    const card = label.closest('[data-slot="card"]')
    expect(card).not.toBeNull()
    expect(card?.textContent).toContain("—")
    expect(card?.textContent).not.toContain("null")
  })

  it("links recent activity rows to the review detail", async () => {
    stubApi({})
    renderDashboard()

    const link = await screen.findByRole("link", { name: "#7 Harden auth" })
    expect(link).toHaveAttribute("href", "/app/reviews/42")
  })

  it("offers installation and repository management for a new instance workspace", async () => {
    const installUrl = "https://github.com/apps/codasaurus/installations/new"
    stubApi({
      role: "maintainer",
      stats: { ...stats, recent_activity: [] },
      setup: { ...setupStatus, github_install_url: installUrl },
    })
    renderDashboard()

    expect(await screen.findByRole("heading", { name: "Run your first review" })).toBeVisible()
    expect(await screen.findByRole("link", { name: "Install GitHub App" })).toHaveAttribute("href", installUrl)
    expect(screen.getByRole("link", { name: "Manage repositories" })).toHaveAttribute("href", "/app/repos")
  })

  it("guides a workspace member to open a PR on a reviewable repository", async () => {
    stubApi({
      instanceWorkspace: false,
      stats: { ...stats, recent_activity: [] },
      repos: [{
        id: 1, github_id: 17, full_name: "acme/web", owner: "acme", name: "web",
        default_branch: "main", installation_id: 2, installation_status: "active",
        private: true, active: true, config_json: null, created_at: "", updated_at: "",
      }],
    })
    renderDashboard()

    expect(await screen.findByRole("link", { name: "View pull requests" })).toHaveAttribute(
      "href", "https://github.com/acme/web/pulls",
    )
  })

  it.each([
    { role: "viewer", instanceWorkspace: true },
    { role: "owner", instanceWorkspace: false },
  ])("keeps instance installation actions out of unauthorized workspaces (%j)", async (options) => {
    stubApi({
      ...options,
      stats: { ...stats, recent_activity: [] },
      setup: { ...setupStatus, github_install_url: "https://github.com/apps/codasaurus/installations/new" },
    })
    renderDashboard()

    const guidance = options.role === "owner"
      ? "This workspace does not have a connected repository."
      : "Ask a workspace owner to connect a GitHub repository."
    expect(await screen.findByText(guidance)).toBeVisible()
    expect(screen.queryByRole("link", { name: "Install GitHub App" })).toBeNull()
  })

  it("renders chart placeholders when analytics arrays are missing", async () => {
    stubApi({ stats: { ...stats, analytics: {} } })
    renderDashboard()

    expect(await screen.findByText("Reviews and findings")).toBeInTheDocument()
    expect(screen.getAllByText("No data yet.")).toHaveLength(3)
  })

  it("shows an error state when the health endpoint fails", async () => {
    stubApi({ healthStatus: 503 })
    renderDashboard()

    expect(await screen.findByText("Something went wrong")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument()
  })

  it("renders a chart placeholder for an all-zero 14-day series", async () => {
    const zeroDays = Array.from({ length: 14 }, (_, index) => ({
      day: `2026-11-${String(index + 1).padStart(2, "0")}`,
      reviews: 0,
      findings: 0,
    }))
    stubApi({ stats: { ...stats, analytics: { reviews_by_day: zeroDays } } })
    renderDashboard()

    expect(await screen.findByText("Reviews and findings")).toBeInTheDocument()
    expect(screen.getAllByText("No data yet.")).toHaveLength(3)
  })
})

describe("app shell health", () => {
  it("shows real offline mode and neutral LLM setup state", async () => {
    stubApi({
      setup: { ...setupStatus, llm: true },
      health: { ...health, offline_mode: true, egress_profile: "offline" },
    })
    renderShell()

    expect(await screen.findByText("Offline · Tier-1 only")).toBeInTheDocument()
    expect(screen.getByText("Setup complete")).toBeInTheDocument()
    expect(screen.getByText("Configured")).toBeInTheDocument()
  })
})
