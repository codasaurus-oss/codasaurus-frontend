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

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  })
}

function stubFetch(
  handler: (url: string, init?: RequestInit) => Response,
  githubStatus: unknown = { enabled: false, password_login_enabled: true }
) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.includes("/api/auth/github/status")) {
      return Promise.resolve(
        githubStatus instanceof Response
          ? githubStatus
          : jsonResponse(githubStatus)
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
    stubFetch((url) => {
      if (url.includes("/api/auth/oidc/status")) {
        return jsonResponse({ enabled: true })
      }
      return authenticatedResponse(false)
    })
    renderLogin(newClient())

    expect(
      await screen.findByRole("link", { name: "Sign in with SSO" })
    ).toHaveAttribute("href", "/api/auth/oidc/login")
  })

  it("hides the SSO link when OIDC is disabled", async () => {
    stubFetch((url) => {
      if (url.includes("/api/auth/oidc/status")) {
        return jsonResponse({ enabled: false })
      }
      return authenticatedResponse(false)
    })
    const client = newClient()
    renderLogin(client)

    await waitFor(() => expect(client.isFetching()).toBe(0))
    expect(
      screen.queryByRole("link", { name: "Sign in with SSO" })
    ).toBeNull()
  })

  it("shows the backend message when sign-in is rejected", async () => {
    stubFetch((url) => {
      if (url.includes("/api/auth/oidc/status")) {
        return jsonResponse({ enabled: false })
      }
      if (url.includes("/api/auth/login")) {
        return jsonResponse({ error: "Invalid email or password" }, { status: 401 })
      }
      return authenticatedResponse(false)
    })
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
    stubFetch((url) => {
      if (url.includes("/api/auth/oidc/status")) {
        return jsonResponse({ enabled: false })
      }
      if (url.includes("/api/auth/login")) {
        return jsonResponse(
          { error: "Too many attempts. Try again in 15 minutes." },
          { status: 429, headers: { "Retry-After": "60" } }
        )
      }
      return authenticatedResponse(false)
    })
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
    stubFetch((url) => {
      if (url.includes("/api/auth/oidc/status")) {
        return jsonResponse({ enabled: false })
      }
      return authenticatedResponse(false)
    })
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
    stubFetch((url) => {
      if (url.includes("/api/auth/oidc/status")) {
        return jsonResponse({ enabled: false })
      }
      if (url.includes("/api/auth/login")) {
        authenticated = true
        return jsonResponse({ user })
      }
      return authenticatedResponse(authenticated)
    })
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

  it("links to GitHub sign-in when the GitHub app is configured", async () => {
    stubFetch(
      (url) => {
        if (url.includes("/api/auth/oidc/status")) {
          return jsonResponse({ enabled: false })
        }
        return authenticatedResponse(false)
      },
      { enabled: true, password_login_enabled: true }
    )
    renderLogin(newClient())

    expect(
      await screen.findByRole("link", { name: "Continue with GitHub" })
    ).toHaveAttribute("href", "/api/auth/github/login")
  })

  it("disables GitHub sign-in when OAuth is not configured", async () => {
    stubFetch(
      (url) => {
        if (url.includes("/api/auth/oidc/status")) {
          return jsonResponse({ enabled: false })
        }
        return authenticatedResponse(false)
      },
      { enabled: false, password_login_enabled: true }
    )
    renderLogin(newClient())

    expect(
      await screen.findByText("GitHub sign-in is not configured")
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Continue with GitHub" })
    ).toBeDisabled()
  })

  it("shows the GitHub-only sign-in framing without a password form", async () => {
    const client = newClient()
    stubFetch(
      (url) => {
        if (url.includes("/api/auth/oidc/status")) {
          return jsonResponse({ enabled: false })
        }
        return authenticatedResponse(false)
      },
      { enabled: true, password_login_enabled: false }
    )
    renderLogin(client)

    expect(
      await screen.findByRole("link", { name: "Continue with GitHub" })
    ).toHaveAttribute("href", "/api/auth/github/login")
    expect(
      screen.getByText("Sign in or sign up with GitHub")
    ).toBeInTheDocument()

    await waitFor(() => expect(client.isFetching()).toBe(0))
    expect(screen.queryByLabelText("Email")).toBeNull()
    expect(screen.queryByLabelText("Password")).toBeNull()
    expect(screen.queryByText("or")).toBeNull()
  })

  it("keeps the password form when password login is enabled", async () => {
    stubFetch(
      (url) => {
        if (url.includes("/api/auth/oidc/status")) {
          return jsonResponse({ enabled: false })
        }
        return authenticatedResponse(false)
      },
      { enabled: true, password_login_enabled: true }
    )
    renderLogin(newClient())

    expect(await screen.findByLabelText("Email")).toBeInTheDocument()
    expect(screen.getByLabelText("Password")).toBeInTheDocument()
    expect(screen.getByText("or")).toBeInTheDocument()
  })

  it("points at the OAuth environment variables without password advice", async () => {
    stubFetch(
      (url) => {
        if (url.includes("/api/auth/oidc/status")) {
          return jsonResponse({ enabled: false })
        }
        return authenticatedResponse(false)
      },
      { enabled: false, password_login_enabled: false }
    )
    renderLogin(newClient())

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("GitHub sign-in is not configured")
    expect(alert).toHaveTextContent("GITHUB_OAUTH_CLIENT_ID")
    expect(alert).toHaveTextContent("GITHUB_OAUTH_CLIENT_SECRET")
    expect(alert).not.toHaveTextContent(/password/i)
    expect(
      screen.getByRole("button", { name: "Continue with GitHub" })
    ).toBeDisabled()
    expect(screen.queryByLabelText("Email")).toBeNull()
    expect(screen.queryByLabelText("Password")).toBeNull()
  })

  it("falls back to password login when the GitHub status request fails", async () => {
    stubFetch(
      (url) => {
        if (url.includes("/api/auth/oidc/status")) {
          return jsonResponse({ enabled: false })
        }
        return authenticatedResponse(false)
      },
      jsonResponse({ error: "Not found" }, { status: 404 })
    )
    renderLogin(newClient())

    expect(await screen.findByLabelText("Email")).toBeInTheDocument()
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "GitHub sign-in is unavailable"
    )
  })

  it("says the first GitHub sign-in creates the account", async () => {
    stubFetch((url) => {
      if (url.includes("/api/auth/oidc/status")) {
        return jsonResponse({ enabled: false })
      }
      return authenticatedResponse(false)
    })
    renderLogin(newClient())

    expect(
      await screen.findByText(/no separate signup form/)
    ).toBeInTheDocument()
  })
})
