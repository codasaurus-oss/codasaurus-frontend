import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { cn } from "cn"
import { useState } from "react"
import { useNavigate } from "react-router"

import { BrandMark } from "@/components/common/brand-mark"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { apiFetch } from "@/lib/api/client"
import { organizationsQueryOptions, queryKeys } from "@/lib/api/queries"
import { createdOrganizationSchema } from "@/lib/api/schemas"

type SelectWorkspaceInput = { organization_id: string }

function WorkspaceRoute() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const memberships = useQuery(organizationsQueryOptions)
  const [selected, setSelected] = useState<string | null>(null)
  const [name, setName] = useState("")
  const [slug, setSlug] = useState("")

  const choose = useMutation({
    mutationFn: (input: SelectWorkspaceInput) =>
      apiFetch("/api/onboarding/workspace", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.onboardingStatus })
      navigate("/onboarding/connect")
    },
  })

  const create = useMutation({
    mutationFn: () =>
      apiFetch(
        "/api/organizations",
        {
          method: "POST",
          body: JSON.stringify({ name: name.trim(), slug: slug.trim() }),
        },
        createdOrganizationSchema
      ),
    onSuccess: async (created) => {
      setSelected(created.organization.id)
      await queryClient.invalidateQueries({ queryKey: queryKeys.organizations })
    },
  })

  const organizations = memberships.data?.organizations ?? []

  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="flex w-full max-w-xl flex-col gap-6">
        <div className="flex items-center gap-2 font-medium">
          <BrandMark size={28} />
          Codasaurus
        </div>
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-2xl leading-snug font-medium">
            Choose your workspace
          </h1>
          <p className="text-sm text-muted-foreground">
            Reviews and findings are scoped to the organization you pick.
          </p>
        </div>

        {memberships.isPending ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : memberships.isError ? (
          <Alert variant="destructive">
            <AlertTitle>Could not load your workspaces</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-2">
              <span>{memberships.error.message}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void memberships.refetch()}
              >
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        ) : organizations.length === 0 ? (
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm font-medium">
              Workspace name
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Slug
              <Input
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
              />
            </label>
            <Button
              variant="outline"
              disabled={create.isPending}
              onClick={() => create.mutate()}
            >
              {create.isPending ? "Creating…" : "Create workspace"}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {organizations.map((organization) => (
              <label key={organization.id} className="block cursor-pointer">
                <input
                  type="radio"
                  name="workspace"
                  value={organization.id}
                  checked={selected === organization.id}
                  onChange={() => setSelected(organization.id)}
                  className="peer sr-only"
                />
                <Card
                  className={cn(
                    "transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring",
                    selected === organization.id &&
                      "bg-primary/5 ring-2 ring-primary"
                  )}
                >
                  <CardContent className="flex items-center justify-between gap-3">
                    <div className="flex flex-col">
                      <span className="font-medium">{organization.name}</span>
                      <span className="text-sm text-muted-foreground">
                        @{organization.slug}
                      </span>
                    </div>
                    <Badge variant="outline">{organization.role}</Badge>
                  </CardContent>
                </Card>
              </label>
            ))}
          </div>
        )}

        {create.isError ? (
          <Alert variant="destructive">
            <AlertTitle>Could not create this workspace</AlertTitle>
            <AlertDescription>{create.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {choose.isError ? (
          <Alert variant="destructive">
            <AlertTitle>Could not select this workspace</AlertTitle>
            <AlertDescription>{choose.error.message}</AlertDescription>
          </Alert>
        ) : null}

        <Button
          disabled={selected === null || choose.isPending}
          onClick={() => {
            if (selected !== null) choose.mutate({ organization_id: selected })
          }}
        >
          {choose.isPending ? "Saving…" : "Continue"}
        </Button>
      </div>
    </div>
  )
}

export default WorkspaceRoute
