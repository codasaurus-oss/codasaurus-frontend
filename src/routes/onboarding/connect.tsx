import { useQuery } from "@tanstack/react-query"
import { cn } from "cn"
import { useState } from "react"
import { useNavigate } from "react-router"

import { BrandMark } from "@/components/common/brand-mark"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { onboardingStatusQueryOptions } from "@/lib/api/queries"

type ConnectChoice = {
  id: string
  title: string
  description: string
  badge?: string
  disabled?: boolean
  note?: string
}

function ConnectRoute() {
  const navigate = useNavigate()
  const status = useQuery(onboardingStatusQueryOptions)
  const [selected, setSelected] = useState<string | null>(null)

  const choices: ConnectChoice[] = [
    ...(status.data?.mode === "saas"
      ? [
          {
            id: "marketplace",
            title: "Use the Codasaurus App",
            badge: "Recommended",
            description:
              "Install the Codasaurus GitHub App from the marketplace and reviews start on every new pull request.",
          },
        ]
      : []),
    {
      id: "own-app",
      title: "Create your own App",
      description:
        "Register a GitHub App for this instance and point its webhook at Codasaurus.",
    },
    {
      id: "pem",
      title: "Paste a PEM",
      description: "Upload the GitHub App private key directly.",
      disabled: true,
      note: "Available once self-hosted PEM upload is supported.",
    },
  ]

  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="flex w-full max-w-xl flex-col gap-6">
        <div className="flex items-center gap-2 font-medium">
          <BrandMark size={28} />
          Codasaurus
        </div>
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-2xl leading-snug font-medium">
            Connect GitHub
          </h1>
          <p className="text-sm text-muted-foreground">
            Codasaurus needs a GitHub App to read pull requests and post
            reviews.
          </p>
        </div>

        {status.isPending ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : status.isError ? (
          <Alert variant="destructive">
            <AlertTitle>Could not load your connection options</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-2">
              <span>{status.error.message}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void status.refetch()}
              >
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <div className="flex flex-col gap-3">
            {choices.map((choice) => (
              <label key={choice.id} className="block cursor-pointer">
                <input
                  type="radio"
                  name="github-connection"
                  value={choice.id}
                  checked={selected === choice.id}
                  onChange={() => setSelected(choice.id)}
                  disabled={choice.disabled}
                  className="peer sr-only"
                />
                <Card
                  className={cn(
                    "transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring",
                    choice.disabled && "opacity-60",
                    selected === choice.id && "bg-primary/5 ring-2 ring-primary"
                  )}
                >
                  <CardContent className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium">{choice.title}</span>
                      {choice.badge ? (
                        <Badge variant="outline">{choice.badge}</Badge>
                      ) : null}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {choice.description}
                    </p>
                    {choice.note ? (
                      <p className="text-xs text-muted-foreground">
                        {choice.note}
                      </p>
                    ) : null}
                  </CardContent>
                </Card>
              </label>
            ))}
          </div>
        )}

        <Button
          disabled={selected === null}
          onClick={() => navigate("/onboarding/repos")}
        >
          Continue
        </Button>
      </div>
    </div>
  )
}

export default ConnectRoute
