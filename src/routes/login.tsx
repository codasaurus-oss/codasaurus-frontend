import { useQuery } from "@tanstack/react-query"
import { SunMoonIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { oidcStatusQueryOptions } from "@/lib/api/queries"
import { useTheme } from "@/lib/theme/theme-provider"

// The GitHub mark is not in lucide and no other copy ships in the bundle.
function GithubMark() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4">
      <path d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656" />
    </svg>
  )
}

function LoginRoute() {
  const oidc = useQuery(oidcStatusQueryOptions)
  const { theme, setTheme } = useTheme()
  const githubEnabled = oidc.data?.github_oauth_enabled === true
  const disabled = oidc.isPending || oidc.isError || !githubEnabled

  // A system theme has no explicit value to flip, so read the resolved class.
  const toggleTheme = () => {
    const dark =
      theme === "system"
        ? document.documentElement.classList.contains("dark")
        : theme === "dark"
    setTheme(dark ? "light" : "dark")
  }

  const statusMessage = oidc.isError
    ? "Could not reach the server."
    : oidc.isSuccess && !githubEnabled
      ? "GitHub sign-in is not configured on this instance."
      : null

  return (
    <div className="relative flex min-h-svh flex-col bg-background">
      <Button
        variant="outline"
        size="icon"
        className="absolute top-4 right-4"
        aria-label="Toggle theme"
        onClick={toggleTheme}
      >
        <SunMoonIcon />
      </Button>
      <main className="flex flex-1 flex-col items-center justify-center px-6 py-16">
        <div className="flex w-[356px] max-w-full flex-col items-center text-center">
          <img
            src="/brand/light/logo-stacked.svg"
            alt="Codasaurus"
            width={220}
            height={131}
            className="h-auto w-[220px] dark:hidden"
          />
          <img
            src="/brand/dark/logo-stacked.svg"
            alt="Codasaurus"
            width={220}
            height={131}
            className="hidden h-auto w-[220px] dark:block"
          />
          <h1 className="mt-8 font-heading text-3xl font-semibold">
            Let&apos;s get started
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Sign in or create an account with GitHub.
          </p>
          <Button
            className="mt-8 h-12 w-[356px] max-w-full rounded-lg"
            disabled={disabled}
            render={
              disabled ? undefined : (
                <a href="/api/auth/github/start" />
              )
            }
          >
            <GithubMark />
            Continue with GitHub
          </Button>
          <p className="mt-3 text-xs text-muted-foreground">
            New here? Your account is created automatically.
          </p>
          {statusMessage ? (
            <p className="mt-1 text-xs text-muted-foreground">{statusMessage}</p>
          ) : null}
        </div>
      </main>
      <footer className="flex items-center justify-center gap-2 pb-8 text-xs text-muted-foreground">
        <a
          href="https://codasaurus-oss.github.io/terms/"
          className="underline-offset-4 hover:underline"
        >
          Terms of service
        </a>
        <span aria-hidden="true">•</span>
        <a
          href="https://codasaurus-oss.github.io/privacy/"
          className="underline-offset-4 hover:underline"
        >
          Privacy policy
        </a>
      </footer>
    </div>
  )
}

export default LoginRoute
