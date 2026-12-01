import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, describe, expect, it, vi } from "vitest"

import { AuthProvider } from "@/lib/auth/auth-context"
import LoginRoute from "@/routes/login"

const user = {
  email: "owner@example.com",
  role: "owner",
  auth_provider: "local",
  is_bootstrap: false,
}

const GITHUB_ENABLED = { enabled: true, provider: "github" }
const GITHUB_DISABLED = { enabled: false }
const PASSWORD_ENABLED = { password_login_enabled: true }
const PASSWORD_DISABLED = { password_login_enabled: false }

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  })
}

function stubFetch(
  handler: (url: string, init?: RequestInit) => Response,
  oidcStatus: unknown,
  onboardingStatus: unknown
) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.includes("/api/auth/oidc/status")) {
      return Promise.resolve(
        oidcStatus instanceof Response ? oidcStatus : jsonResponse(oidcStatus)
      )
    }
    if (url.includes("/api/onboarding/status")) {
      return Promise.resolve(
        onboardingStatus instanceof Response
          ? onboardingStatus
          : jsonResponse(onboardingStatus)
      )
    }
    return Promise.resolve(handler(url, init))
  })
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

function authenticatedResponse(authenticated: boolean) {
  return jsonResponse({
    authenticated,
    user: authenticated ? user : null,
  })
}

function newClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

function renderLogin(client: QueryClient, from?: string) {
  const entry = from
    ? { pathname: "/login", state: { from } }
    : { pathname: "/login" }

  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/login" element={<LoginRoute />} />
            <Route path="/app/reviews" element={<div>reviews destination</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("login route", () => {
  it("shows the SSO link when OIDC is enabled", async () => {
    stubFetch(
      () => authenticatedResponse(false),
      GITHUB_ENABLED,
      PASSWORD_ENABLED
    )
    renderLogin(newClient())

    expect(
      await screen.findByRole("link", { name: "Sign in with SSO" })
    ).toHaveAttribute("href", "/api/auth/oidc/login")
  })

  it("hides the SSO link when OIDC is disabled", async () => {
    stubFetch(
      () => authenticatedResponse(false),
      GITHUB_DISABLED,
      PASSWORD_ENABLED
    )
    const client = newClient()
    renderLogin(client)

    await waitFor(() => expect(client.isFetching()).toBe(0))
    expect(
      screen.queryByRole("link", { name: "Sign in with SSO" })
    ).toBeNull()
  })

  it("links to GitHub sign-in when OIDC is enabled", async () => {
    stubFetch(
      () => authenticatedResponse(false),
      GITHUB_ENABLED,
      PASSWORD_DISABLED
    )
    renderLogin(newClient())

    expect(
      await screen.findByRole("link", { name: "Continue with GitHub" })
    ).toHaveAttribute("href", "/api/auth/oidc/login?idp=github")
  })

  it("disables GitHub sign-in when OIDC is not configured", async () => {
    stubFetch(
      () => authenticatedResponse(false),
      GITHUB_DISABLED,
      PASSWORD_ENABLED
    )
    const client = newClient()
    renderLogin(client)

    expect(
      await screen.findByText("GitHub sign-in is not configured on this instance yet")
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Continue with GitHub" })
    ).toBeDisabled()
    await waitFor(() => expect(client.isFetching()).toBe(0))
  })

  it("offers a retry when the sign-in status request fails", async () => {
    const fetchMock = stubFetch(
      () => authenticatedResponse(false),
      jsonResponse({ error: "Not found" }, { status: 404 }),
      PASSWORD_ENABLED
    )
    renderLogin(newClient())

    expect(
      await screen.findByText("Sign-in status could not be loaded")
    ).toBeInTheDocument()
    const retry = screen.getByRole("button", { name: "Retry" })

    const statusCalls = () =>
      fetchMock.mock.calls.filter((call) =>
        String(call[0]).includes("/api/auth/oidc/status")
      ).length
    expect(statusCalls()).toBe(1)
    fireEvent.click(retry)
    await waitFor(() => expect(statusCalls()).toBe(2))
  })

  it("shows the backend message when sign-in is rejected", async () => {
    stubFetch(
      (url) => {
        if (url.includes("/api/auth/login")) {
          return jsonResponse({ error: "Invalid email or password" }, { status: 401 })
        }
        return authenticatedResponse(false)
      },
      GITHUB_DISABLED,
      PASSWORD_ENABLED
    )
    renderLogin(newClient())

    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: "owner@example.com" },
    })
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "wrong-password" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }))

    expect(await screen.findByText("Invalid email or password")).toBeInTheDocument()
  })

  it("shows the retry-after window when rate limited", async () => {
    stubFetch(
      (url) => {
        if (url.includes("/api/auth/login")) {
          return jsonResponse(
            { error: "Too many attempts. Try again in 15 minutes." },
            { status: 429, headers: { "Retry-After": "60" } }
          )
        }
        return authenticatedResponse(false)
      },
      GITHUB_DISABLED,
      PASSWORD_ENABLED
    )
    renderLogin(newClient())

    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: "owner@example.com" },
    })
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "wrong-password" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }))

    expect(
      await screen.findByText(
        "Too many attempts. Try again in 15 minutes. Please try again shortly."
      )
    ).toBeInTheDocument()
  })

  it("associates field errors with their inputs", async () => {
    stubFetch(
      () => authenticatedResponse(false),
      GITHUB_DISABLED,
      PASSWORD_ENABLED
    )
    renderLogin(newClient())

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }))

    const email = screen.getByLabelText("Email")
    const emailError = await screen.findByText("Enter a valid email address")
    expect(email).toHaveAttribute("aria-describedby", "login-email-error")
    expect(emailError).toHaveAttribute("id", "login-email-error")
    expect(screen.getByLabelText("Password")).toHaveAttribute(
      "aria-describedby",
      "login-password-error"
    )
  })

  it("returns to the intended route after signing in", async () => {
    let authenticated = false
    stubFetch(
      (url) => {
        if (url.includes("/api/auth/login")) {
          authenticated = true
          return jsonResponse({ user })
        }
        return authenticatedResponse(authenticated)
      },
      GITHUB_DISABLED,
      PASSWORD_ENABLED
    )
    renderLogin(newClient(), "/app/reviews")

    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: "owner@example.com" },
    })
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct-password" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }))

    expect(await screen.findByText("reviews destination")).toBeInTheDocument()
  })

  it("shows the GitHub-only sign-in framing without a password form", async () => {
    stubFetch(
      () => authenticatedResponse(false),
      GITHUB_ENABLED,
      PASSWORD_DISABLED
    )
    const client = newClient()
    renderLogin(client)

    expect(
      await screen.findByRole("link", { name: "Continue with GitHub" })
    ).toHaveAttribute("href", "/api/auth/oidc/login?idp=github")
    expect(
      screen.getByText("Sign in or sign up with GitHub")
    ).toBeInTheDocument()

    await waitFor(() => expect(client.isFetching()).toBe(0))
    expect(screen.queryByLabelText("Email")).toBeNull()
    expect(screen.queryByLabelText("Password")).toBeNull()
    expect(screen.queryByText("or")).toBeNull()
  })

  it("keeps the password form when onboarding reports password login enabled", async () => {
    stubFetch(
      () => authenticatedResponse(false),
      GITHUB_DISABLED,
      PASSWORD_ENABLED
    )
    renderLogin(newClient())

    expect(await screen.findByLabelText("Email")).toBeInTheDocument()
    expect(screen.getByLabelText("Password")).toBeInTheDocument()
    expect(screen.getByText("or")).toBeInTheDocument()
  })

  it("hides the password form when onboarding reports password login disabled", async () => {
    stubFetch(
      () => authenticatedResponse(false),
      GITHUB_DISABLED,
      PASSWORD_DISABLED
    )
    const client = newClient()
    renderLogin(client)

    await waitFor(() => expect(client.isFetching()).toBe(0))
    expect(screen.queryByLabelText("Email")).toBeNull()
    expect(screen.queryByLabelText("Password")).toBeNull()
  })

  it("points at the missing configuration without password advice", async () => {
    stubFetch(
      () => authenticatedResponse(false),
      GITHUB_DISABLED,
      PASSWORD_DISABLED
    )
    renderLogin(newClient())

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent(
      "GitHub sign-in is not configured on this instance yet"
    )
    expect(alert).not.toHaveTextContent(/password/i)
    expect(
      screen.getByRole("button", { name: "Continue with GitHub" })
    ).toBeDisabled()
    expect(screen.queryByLabelText("Email")).toBeNull()
    expect(screen.queryByLabelText("Password")).toBeNull()
  })

  it("says the first GitHub sign-in creates the account", async () => {
    stubFetch(
      () => authenticatedResponse(false),
      GITHUB_DISABLED,
      PASSWORD_ENABLED
    )
    renderLogin(newClient())

    expect(
      await screen.findByText(/no separate signup form/)
    ).toBeInTheDocument()
  })
})
