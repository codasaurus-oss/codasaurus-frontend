import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { ThemeProvider } from "@/lib/theme/theme-provider"
import LoginRoute from "@/routes/login"

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
})

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  })
}

// The login route may only need the public OIDC status; any other call is a bug.
function stubStatus(status: () => Response | Promise<Response>) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes("/api/auth/oidc/status")) {
      return Promise.resolve(status())
    }
    throw new Error(`unexpected request ${url}`)
  })
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

function renderLogin() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <LoginRoute />
      </ThemeProvider>
    </QueryClientProvider>
  )
  return client
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  document.documentElement.className = ""
  localStorage.clear()
})

describe("login route", () => {
  it("shows the sign-in copy", async () => {
    stubStatus(() => jsonResponse({ github_oauth_enabled: true, enabled: false }))
    renderLogin()

    expect(
      await screen.findByRole("heading", { name: "Let's get started" })
    ).toBeInTheDocument()
    expect(
      screen.getByText("Sign in or create an account with GitHub.")
    ).toBeInTheDocument()
    expect(
      screen.getByText("New here? Your account is created automatically.")
    ).toBeInTheDocument()
  })

  it("links to GitHub sign-in when the provider is enabled", async () => {
    const fetchMock = stubStatus(() => jsonResponse({ github_oauth_enabled: true, enabled: false }))
    renderLogin()

    expect(
      await screen.findByRole("link", { name: "Continue with GitHub" })
    ).toHaveAttribute("href", "/api/auth/github/start")
    expect(
      fetchMock.mock.calls.every((call) =>
        String(call[0]).includes("/api/auth/oidc/status")
      )
    ).toBe(true)
    expect(
      fetchMock.mock.calls.some((call) =>
        String(call[0]).includes("/api/onboarding/status")
      )
    ).toBe(false)
  })

  it("disables sign-in and explains when GitHub is not configured", async () => {
    stubStatus(() => jsonResponse({ enabled: false }))
    renderLogin()

    const message = await screen.findByText(
      "GitHub sign-in is not configured on this instance."
    )
    expect(message).toBeInTheDocument()
    expect(
      screen.getAllByText("GitHub sign-in is not configured on this instance.")
    ).toHaveLength(1)
    expect(
      screen.getByRole("button", { name: "Continue with GitHub" })
    ).toBeDisabled()
    expect(screen.queryByRole("link", { name: "Continue with GitHub" })).toBeNull()
  })

  it("disables sign-in with a plain message when the status request fails", async () => {
    stubStatus(() => jsonResponse({ error: "boom" }, { status: 500 }))
    renderLogin()

    expect(await screen.findByText("Could not reach the server.")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Continue with GitHub" })
    ).toBeDisabled()
    expect(screen.queryByRole("link", { name: "Continue with GitHub" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull()
  })

  it("keeps the button disabled while the status is loading", () => {
    stubStatus(() => new Promise<Response>(() => {}))
    renderLogin()

    expect(
      screen.getByRole("button", { name: "Continue with GitHub" })
    ).toBeDisabled()
    expect(screen.queryByText("Could not reach the server.")).toBeNull()
    expect(
      screen.queryByText("GitHub sign-in is not configured on this instance.")
    ).toBeNull()
  })

  it("switches the theme class when the toggle is clicked", async () => {
    stubStatus(() => jsonResponse({ github_oauth_enabled: true, enabled: false }))
    renderLogin()

    await waitFor(() =>
      expect(document.documentElement).toHaveClass("light")
    )
    const toggle = screen.getByRole("button", { name: "Toggle theme" })

    fireEvent.click(toggle)
    await waitFor(() => expect(document.documentElement).toHaveClass("dark"))
    expect(document.documentElement).not.toHaveClass("light")

    fireEvent.click(toggle)
    await waitFor(() => expect(document.documentElement).toHaveClass("light"))
  })

  it("links to the hosted legal pages", () => {
    stubStatus(() => jsonResponse({ github_oauth_enabled: true, enabled: false }))
    renderLogin()

    expect(screen.getByRole("link", { name: "Terms of service" })).toHaveAttribute(
      "href",
      "https://codasaurus-oss.github.io/terms/"
    )
    expect(screen.getByRole("link", { name: "Privacy policy" })).toHaveAttribute(
      "href",
      "https://codasaurus-oss.github.io/privacy/"
    )
  })

  it("offers no password form, separator or alert", async () => {
    stubStatus(() => jsonResponse({ github_oauth_enabled: true, enabled: false }))
    const client = renderLogin()

    await waitFor(() => expect(client.isFetching()).toBe(0))
    expect(screen.queryByLabelText("Email")).toBeNull()
    expect(screen.queryByLabelText("Password")).toBeNull()
    expect(screen.queryByRole("separator")).toBeNull()
    expect(screen.queryByRole("alert")).toBeNull()
    expect(screen.queryByText(/^or$/)).toBeNull()
  })
})
