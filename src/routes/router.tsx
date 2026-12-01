import { useQuery } from "@tanstack/react-query"
import type { ComponentType } from "react"
import { createHashRouter, Navigate, Outlet, useLocation, useRouteError } from "react-router"

import { ErrorState } from "@/components/common/error-state"
import { LoadingState } from "@/components/common/loading-state"
import { AppShell } from "@/components/layout/app-shell"
import { ErrorBoundary } from "@/components/layout/error-boundary"
import { NotFound } from "@/components/layout/not-found"
import { onboardingStatusQueryOptions, setupStatusQueryOptions } from "@/lib/api/queries"
import type { OnboardingStatus } from "@/lib/api/schemas"
import { useAuth } from "@/lib/auth/auth-context"

type RouteModule = { default: ComponentType }

function lazyRoute(loader: () => Promise<RouteModule>) {
  return {
    lazy: async () => ({ Component: (await loader()).default }),
  }
}

function PageLoading() {
  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="w-full max-w-md">
        <LoadingState rows={4} />
      </div>
    </div>
  )
}

function RouteError() {
  const error = useRouteError()
  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="w-full max-w-md">
        <ErrorState error={error} />
      </div>
    </div>
  )
}

function RootLayout() {
  return <Outlet />
}

function AuthOutage() {
  const { refresh } = useAuth()
  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="w-full max-w-md">
        <ErrorState
          error="Cannot reach the server. Check your connection and try again."
          onRetry={() => void refresh()}
        />
      </div>
    </div>
  )
}

// A server that predates the onboarding endpoints omits these fields, which
// must read as "nothing to do" rather than a forced redirect.
function onboardingTarget(status: OnboardingStatus | undefined) {
  if (!status) return null
  if (status.has_workspace === false) return "/onboarding/workspace"
  if (status.github_connected === false) return "/onboarding/connect"
  return null
}

function RootRedirect() {
  const { status } = useAuth()
  const setup = useQuery(setupStatusQueryOptions)
  const onboarding = useQuery(onboardingStatusQueryOptions)
  const target = onboardingTarget(onboarding.data)

  if (status === "loading") {
    return <PageLoading />
  }
  if (status === "error") {
    return <AuthOutage />
  }
  if (setup.isPending) {
    return <PageLoading />
  }
  if (onboarding.data?.mode !== "saas" && setup.data && !setup.data.admin) {
    return <Navigate to="/setup" replace />
  }
  if (status === "authenticated" && target) {
    return <Navigate to={target} replace />
  }
  return (
    <Navigate
      to={status === "authenticated" ? "/app/dashboard" : "/login"}
      replace
    />
  )
}

function RequireAuth() {
  const { status } = useAuth()
  const location = useLocation()
  const setup = useQuery(setupStatusQueryOptions)
  const onboarding = useQuery(onboardingStatusQueryOptions)
  const target = onboardingTarget(onboarding.data)

  if (status === "loading") {
    return <PageLoading />
  }
  if (status === "error") {
    return <AuthOutage />
  }
  if (setup.isPending) {
    return <PageLoading />
  }
  if (onboarding.data?.mode !== "saas" && setup.data && !setup.data.admin) {
    return <Navigate to="/setup" replace />
  }
  if (status === "anonymous") {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    )
  }
  if (target) {
    return <Navigate to={target} replace />
  }
  return (
    <AppShell>
      <ErrorBoundary key={location.pathname}>
        <Outlet />
      </ErrorBoundary>
    </AppShell>
  )
}

// Only the workspace step gates the wizard: later steps mutate server state
// that this status payload does not reflect yet, so redirecting on them would
// bounce connect → repos → connect.
function RequireOnboarding() {
  const { status } = useAuth()
  const location = useLocation()
  const onboarding = useQuery(onboardingStatusQueryOptions)
  const setup = useQuery(setupStatusQueryOptions)

  if (status === "loading" || onboarding.isPending) {
    return <PageLoading />
  }
  if (status === "anonymous") {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    )
  }
  if (status === "error" || onboarding.isError) {
    return <AuthOutage />
  }
  if (setup.isPending) {
    return <PageLoading />
  }
  if (onboarding.data?.mode !== "saas" && setup.data && !setup.data.admin) {
    return <Navigate to="/setup" replace />
  }
  if (
    onboarding.data?.has_workspace === false &&
    location.pathname !== "/onboarding/workspace"
  ) {
    return <Navigate to="/onboarding/workspace" replace />
  }
  return <Outlet />
}

// Setup is self-hosted first-run only; a SaaS instance already has an owner.
function RequireSelfHostedSetup() {
  const onboarding = useQuery(onboardingStatusQueryOptions)

  if (onboarding.isPending) {
    return <PageLoading />
  }
  if (onboarding.data?.mode === "saas") {
    return <Navigate to="/app/dashboard" replace />
  }
  return <Outlet />
}

const router = createHashRouter([
  {
    element: <RootLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <RootRedirect /> },
      { path: "login", ...lazyRoute(() => import("@/routes/login")) },
      { path: "invite/:token", ...lazyRoute(() => import("@/routes/invite")) },
      {
        element: <RequireSelfHostedSetup />,
        children: [
          { path: "setup", ...lazyRoute(() => import("@/routes/setup")) },
          {
            path: "setup/github",
            ...lazyRoute(() => import("@/routes/setup-github")),
          },
          {
            path: "setup/complete",
            ...lazyRoute(() => import("@/routes/setup-complete")),
          },
        ],
      },
      {
        path: "onboarding",
        element: <RequireOnboarding />,
        children: [
          {
            path: "workspace",
            ...lazyRoute(() => import("@/routes/onboarding/workspace")),
          },
          {
            path: "connect",
            ...lazyRoute(() => import("@/routes/onboarding/connect")),
          },
          {
            path: "repos",
            ...lazyRoute(() => import("@/routes/onboarding/repos")),
          },
          {
            path: "complete",
            ...lazyRoute(() => import("@/routes/onboarding/complete")),
          },
        ],
      },
      {
        path: "app",
        element: <RequireAuth />,
        children: [
          {
            path: "dashboard",
            ...lazyRoute(() => import("@/routes/dashboard")),
          },
          { path: "triage", ...lazyRoute(() => import("@/routes/triage")) },
          {
            path: "reviews",
            ...lazyRoute(() => import("@/routes/reviews")),
          },
          {
            path: "reviews/:id",
            ...lazyRoute(() => import("@/routes/review-detail")),
          },
          { path: "repos", ...lazyRoute(() => import("@/routes/repos")) },
          {
            path: "settings",
            ...lazyRoute(() => import("@/routes/settings")),
          },
          { path: "users", ...lazyRoute(() => import("@/routes/users")) },
          { path: "audit", ...lazyRoute(() => import("@/routes/audit")) },
          {
            path: "learning",
            ...lazyRoute(() => import("@/routes/learning")),
          },
          { path: "mcp", ...lazyRoute(() => import("@/routes/mcp")) },
        ],
      },
      { path: "*", element: <NotFound /> },
    ],
  },
])

export { RequireAuth, RequireOnboarding, RequireSelfHostedSetup, router }
