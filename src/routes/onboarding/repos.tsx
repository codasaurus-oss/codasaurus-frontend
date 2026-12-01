import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "react-router"

import { BrandMark } from "@/components/common/brand-mark"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { apiFetch } from "@/lib/api/client"
import { onboardingReposQueryOptions, queryKeys } from "@/lib/api/queries"

function ReposRoute() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const repos = useQuery(onboardingReposQueryOptions)

  const complete = useMutation({
    mutationFn: () => apiFetch("/api/onboarding/complete", { method: "POST" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.onboardingStatus })
      navigate("/onboarding/complete")
    },
  })

  const repositories = repos.data?.repositories ?? []

  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="flex w-full max-w-xl flex-col gap-6">
        <div className="flex items-center gap-2 font-medium">
          <BrandMark size={28} />
          Codasaurus
        </div>
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-2xl leading-snug font-medium">
            Review your repositories
          </h1>
          <p className="text-sm text-muted-foreground">
            Codasaurus reviews pull requests in the repositories you granted
            access to.
          </p>
        </div>

        {repos.isPending ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : repos.isError ? (
          <Alert variant="destructive">
            <AlertTitle>Could not load your repositories</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-2">
              <span>{repos.error.message}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void repos.refetch()}
              >
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        ) : repositories.length === 0 ? (
          <Alert>
            <AlertTitle>No repositories were granted yet</AlertTitle>
            <AlertDescription>
              Grant the GitHub App access to at least one repository, then come
              back to this step.
            </AlertDescription>
          </Alert>
        ) : (
          <div className="flex flex-col gap-3">
            {repositories.map((repo) => (
              <Card key={repo.id}>
                <CardContent className="flex items-center justify-between gap-3">
                  <span className="font-medium">{repo.full_name}</span>
                  <div className="flex items-center gap-2">
                    {repo.private ? (
                      <Badge variant="outline">Private</Badge>
                    ) : null}
                    <Badge variant="outline">Granted</Badge>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {complete.isError ? (
          <Alert variant="destructive">
            <AlertTitle>Could not finish onboarding</AlertTitle>
            <AlertDescription>{complete.error.message}</AlertDescription>
          </Alert>
        ) : null}

        <Button
          disabled={complete.isPending || repositories.length === 0}
          onClick={() => complete.mutate()}
        >
          {complete.isPending ? "Finishing…" : "Finish"}
        </Button>
      </div>
    </div>
  )
}

export default ReposRoute
