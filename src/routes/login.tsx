import { useQuery } from "@tanstack/react-query"
import { useLocation } from "react-router"

import { BrandMark } from "@/components/common/brand-mark"
import { LoginForm } from "@/components/login-form"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  githubOAuthStatusQueryOptions,
  oidcStatusQueryOptions,
} from "@/lib/api/queries"

const DEFAULT_ROUTE = "/app/dashboard"

// RequireAuth hands the blocked route over in `state.from` so a return trip
// after sign-in lands where the user was headed.
function intendedRoute(state: unknown) {
  if (typeof state === "object" && state !== null && "from" in state) {
    const from = (state as { from?: unknown }).from
    if (typeof from === "string" && from.startsWith("/")) {
      return from
    }
  }
  return DEFAULT_ROUTE
}

function LoginRoute() {
  const location = useLocation()
  const oidc = useQuery(oidcStatusQueryOptions)
  const github = useQuery(githubOAuthStatusQueryOptions)
  const githubEnabled = github.data?.enabled === true
  // An unreachable status endpoint must not lock the operator out of password
  // login, so a failed query counts as password-enabled.
  const passwordLogin =
    github.isError || github.data?.password_login_enabled === true

  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="flex flex-col gap-6 p-6 md:p-10">
        <a href="#/" className="flex w-fit items-center gap-2 font-medium">
          <BrandMark size={28} />
          Codasaurus
        </a>
        <div className="flex flex-1 items-center justify-center">
          <div className="flex w-full max-w-sm flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h1 className="font-heading text-2xl leading-snug font-medium">
                Sign in or sign up with GitHub
              </h1>
              <p className="text-sm text-muted-foreground">
                The first GitHub sign-in creates your account automatically —
                there is no separate signup form.
              </p>
            </div>
            {githubEnabled ? (
              <Button render={<a href="/api/auth/github/login" />}>
                Continue with GitHub
              </Button>
            ) : (
              <Button disabled>Continue with GitHub</Button>
            )}
            {github.isSuccess && !githubEnabled ? (
              <Alert>
                <AlertTitle>GitHub sign-in is not configured</AlertTitle>
                <AlertDescription>
                  An operator must set GITHUB_OAUTH_CLIENT_ID and
                  GITHUB_OAUTH_CLIENT_SECRET on this instance.
                </AlertDescription>
              </Alert>
            ) : null}
            {github.isError ? (
              <Alert>
                <AlertTitle>GitHub sign-in is unavailable</AlertTitle>
                <AlertDescription>
                  The sign-in status could not be loaded. Try again shortly.
                </AlertDescription>
              </Alert>
            ) : null}
            {passwordLogin ? (
              <>
                <div className="flex items-center gap-3">
                  <Separator className="flex-1" />
                  <span className="text-xs text-muted-foreground">or</span>
                  <Separator className="flex-1" />
                </div>
                <LoginForm
                  from={intendedRoute(location.state)}
                  oidcEnabled={oidc.data?.enabled ?? false}
                  localPasswordEnabled={oidc.data?.local_password_enabled ?? true}
                />
              </>
            ) : null}
          </div>
        </div>
      </div>
      <div className="relative hidden flex-col justify-between overflow-hidden bg-muted/40 p-10 lg:flex">
        <BrandMark size={40} />
        <div className="flex flex-col gap-2">
          <p className="font-heading text-2xl leading-snug font-medium">
            Security review for every pull request.
          </p>
          <p className="text-sm text-muted-foreground">
            Codasaurus flags risky changes before they reach main.
          </p>
        </div>
      </div>
    </div>
  )
}

export default LoginRoute
