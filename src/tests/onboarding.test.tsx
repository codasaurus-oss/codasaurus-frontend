import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import type { ReactElement } from "react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, describe, expect, it, vi } from "vitest"

import { AuthProvider } from "@/lib/auth/auth-context"
import CompleteRoute from "@/routes/onboarding/complete"
import ConnectRoute from "@/routes/onboarding/connect"
import ReposRoute from "@/routes/onboarding/repos"
import WorkspaceRoute from "@/routes/onboarding/workspace"
import { RequireOnboarding, RequireSelfHostedSetup } from "@/routes/router"

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  })
}

function stubFetch(
  handler: (url: string, init?: RequestInit) => Response
) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
    Promise.resolve(handler(String(input), init))
  )
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

function newClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

function renderOnboarding(element: ReactElement, path: string) {
  render(
    <QueryClientProvider client={newClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={path} element={element} />
          <Route path="/onboarding/workspace" element={<div>workspace destination</div>} />
          <Route path="/onboarding/connect" element={<div>connect destination</div>} />
          <Route path="/onboarding/repos" element={<div>repos destination</div>} />
          <Route path="/onboarding/complete" element={<div>complete destination</div>} />
          <Route path="/app/dashboard" element={<div>dashboard destination</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const authenticatedUser = {
  email: "owner@example.com",
  role: "owner",
  auth_provider: "local",
  is_bootstrap: false,
}

function stubGuardFetch(onboardingStatus: unknown) {
  return stubFetch((url) => {
    if (url.includes("/api/auth/me")) {
      return jsonResponse({ authenticated: true, user: authenticatedUser })
    }
    if (url === "/api/setup/status") {
      return jsonResponse({
        database: true,
        llm: true,
        github: true,
        admin: true,
        complete: true,
        public_url: "https://codasaurus.example.com",
      })
    }
    if (url === "/api/onboarding/status") {
      return jsonResponse(onboardingStatus)
    }
    return jsonResponse({})
  })
}

function renderOnboardingGuard(path: string) {
  render(
    <QueryClientProvider client={newClient()}>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/onboarding" element={<RequireOnboarding />}>
              <Route path="workspace" element={<div>workspace destination</div>} />
              <Route path="connect" element={<div>connect destination</div>} />
              <Route path="repos" element={<div>repos destination</div>} />
              <Route path="complete" element={<div>complete destination</div>} />
            </Route>
            <Route path="/setup" element={<div>setup destination</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}

describe("onboarding guard", () => {
  it("sends a user without a workspace back to the workspace step", async () => {
    stubGuardFetch({ has_workspace: false, github_connected: false })
    renderOnboardingGuard("/onboarding/connect")

    expect(await screen.findByText("workspace destination")).toBeInTheDocument()
  })

  it("does not bounce the repos step when GitHub is not connected yet", async () => {
    stubGuardFetch({ has_workspace: true, github_connected: false })
    renderOnboardingGuard("/onboarding/repos")

    expect(await screen.findByText("repos destination")).toBeInTheDocument()
  })
})

describe("setup guard", () => {
  it("skips setup on a SaaS instance and keeps it on a self-hosted one", async () => {
    function renderSetupGuard() {
      render(
        <QueryClientProvider client={newClient()}>
          <MemoryRouter initialEntries={["/setup"]}>
            <Routes>
              <Route element={<RequireSelfHostedSetup />}>
                <Route path="/setup" element={<div>setup destination</div>} />
              </Route>
              <Route path="/app/dashboard" element={<div>dashboard destination</div>} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      )
    }

    stubFetch((url) => {
      if (url === "/api/onboarding/status") {
        return jsonResponse({ mode: "saas" })
      }
      return jsonResponse({})
    })
    renderSetupGuard()

    expect(await screen.findByText("dashboard destination")).toBeInTheDocument()

    cleanup()

    stubFetch((url) => {
      if (url === "/api/onboarding/status") {
        return jsonResponse({ mode: "self-hosted" })
      }
      return jsonResponse({})
    })
    renderSetupGuard()

    expect(await screen.findByText("setup destination")).toBeInTheDocument()
  })
})

describe("onboarding workspace step", () => {
  it("lists the existing organizations and posts the chosen one", async () => {
    const fetchMock = stubFetch((url) => {
      if (url === "/api/organizations") {
        return jsonResponse({
          active_organization_id: "1",
          instance_workspace: false,
          organizations: [
            { id: "1", slug: "acme", name: "Acme", role: "owner" },
            { id: "2", slug: "beta", name: "Beta", role: "maintainer" },
          ],
        })
      }
      return jsonResponse({})
    })
    renderOnboarding(<WorkspaceRoute />, "/onboarding/workspace")

    expect(await screen.findByText("Acme")).toBeInTheDocument()
    expect(screen.getByText("@acme")).toBeInTheDocument()
    expect(screen.getByText("Beta")).toBeInTheDocument()
    expect(screen.getByText("@beta")).toBeInTheDocument()
    expect(screen.getByText("owner")).toBeInTheDocument()
    expect(screen.getByText("maintainer")).toBeInTheDocument()

    const continueButton = screen.getByRole("button", { name: "Continue" })
    expect(continueButton).toBeDisabled()

    fireEvent.click(screen.getByRole("radio", { name: /Beta/ }))
    await waitFor(() => expect(continueButton).toBeEnabled())
    fireEvent.click(continueButton)

    await waitFor(() =>
      expect(screen.getByText("connect destination")).toBeInTheDocument()
    )
    const post = fetchMock.mock.calls.find(
      ([url, init]) =>
        String(url) === "/api/onboarding/workspace" && init?.method === "POST"
    )
    expect(post).toBeDefined()
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      organization_id: "2",
    })
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).includes("/api/onboarding/github/orgs")
      )
    ).toBe(false)
  })

  it("creates the first workspace when the account has none", async () => {
    let organizations: Array<Record<string, string>> = []
    const fetchMock = stubFetch((url, init) => {
      if (url === "/api/organizations" && init?.method === "POST") {
        const created = { id: "9", slug: "newco", name: "New Co", role: "owner" }
        organizations = [created]
        return jsonResponse({ organization: created })
      }
      if (url === "/api/organizations") {
        return jsonResponse({
          active_organization_id: "9",
          instance_workspace: false,
          organizations,
        })
      }
      return jsonResponse({})
    })
    renderOnboarding(<WorkspaceRoute />, "/onboarding/workspace")

    fireEvent.change(await screen.findByLabelText("Workspace name"), {
      target: { value: "New Co" },
    })
    fireEvent.change(screen.getByLabelText("Slug"), {
      target: { value: "newco" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Create workspace" }))

    expect(await screen.findByText("@newco")).toBeInTheDocument()
    const post = fetchMock.mock.calls.find(
      ([url, init]) =>
        String(url) === "/api/organizations" && init?.method === "POST"
    )
    expect(post).toBeDefined()
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      name: "New Co",
      slug: "newco",
    })
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).includes("/api/onboarding/github/orgs")
      )
    ).toBe(false)

    const continueButton = screen.getByRole("button", { name: "Continue" })
    await waitFor(() => expect(continueButton).toBeEnabled())
  })
})

describe("onboarding connect step", () => {
  it("offers the marketplace app on a SaaS instance and blocks the PEM option", async () => {
    stubFetch((url) => {
      if (url === "/api/onboarding/status") {
        return jsonResponse({ mode: "saas", has_workspace: true })
      }
      return jsonResponse({})
    })
    renderOnboarding(<ConnectRoute />, "/onboarding/connect")

    expect(await screen.findByText("Use the Codasaurus App")).toBeInTheDocument()
    expect(screen.getByText("Recommended")).toBeInTheDocument()
    expect(screen.getByText("Create your own App")).toBeInTheDocument()
    expect(
      screen.getByText("Available once self-hosted PEM upload is supported.")
    ).toBeInTheDocument()
    expect(screen.getByRole("radio", { name: /Paste a PEM/ })).toBeDisabled()

    const continueButton = screen.getByRole("button", { name: "Continue" })
    expect(continueButton).toBeDisabled()

    fireEvent.click(screen.getByRole("radio", { name: /Use the Codasaurus App/ }))
    await waitFor(() => expect(continueButton).toBeEnabled())
    fireEvent.click(continueButton)

    expect(await screen.findByText("repos destination")).toBeInTheDocument()
  })

  it("hides the marketplace app on a self-hosted instance", async () => {
    stubFetch((url) => {
      if (url === "/api/onboarding/status") {
        return jsonResponse({ mode: "self-hosted" })
      }
      return jsonResponse({})
    })
    renderOnboarding(<ConnectRoute />, "/onboarding/connect")

    expect(await screen.findByText("Create your own App")).toBeInTheDocument()
    expect(screen.queryByText("Use the Codasaurus App")).toBeNull()
  })
})

describe("onboarding repos step", () => {
  it("lists granted repositories and finishes onboarding", async () => {
    const fetchMock = stubFetch((url) => {
      if (url === "/api/onboarding/repos") {
        return jsonResponse({
          repositories: [
            { id: 1, full_name: "acme/api", private: true },
            { id: 2, full_name: "acme/web" },
          ],
        })
      }
      return jsonResponse({})
    })
    renderOnboarding(<ReposRoute />, "/onboarding/repos")

    expect(await screen.findByText("acme/api")).toBeInTheDocument()
    expect(screen.getByText("acme/web")).toBeInTheDocument()
    expect(screen.getByText("Private")).toBeInTheDocument()
    expect(screen.getAllByText("Granted")).toHaveLength(2)

    fireEvent.click(screen.getByRole("button", { name: "Finish" }))

    expect(await screen.findByText("complete destination")).toBeInTheDocument()
    const post = fetchMock.mock.calls.find(
      ([url, init]) =>
        String(url) === "/api/onboarding/complete" && init?.method === "POST"
    )
    expect(post).toBeDefined()
  })
})

describe("onboarding complete step", () => {
  it("shows the next steps and links to the dashboard", async () => {
    renderOnboarding(<CompleteRoute />, "/onboarding/complete")

    expect(
      screen.getByText("You're ready for your first review")
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Go to dashboard" }))

    expect(await screen.findByText("dashboard destination")).toBeInTheDocument()
  })
})
