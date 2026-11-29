import { useQuery } from "@tanstack/react-query"
import { ArrowRightIcon, GitPullRequestIcon } from "lucide-react"
import { Link } from "react-router"

import { ErrorState } from "@/components/common/error-state"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card"
import {
  organizationsQueryOptions,
  reposQueryOptions,
} from "@/lib/api/queries"
import { useAuth } from "@/lib/auth/auth-context"
import { can } from "@/lib/auth/roles"

export function FirstReview({ installUrl }: { installUrl?: string | null }) {
  const { user } = useAuth()
  const organizations = useQuery(organizationsQueryOptions)
  const repos = useQuery(reposQueryOptions)
  const canConnect = organizations.data?.instance_workspace === true && can(user?.role, "maintain")
  const reviewable = repos.data?.find(
    (repo) => repo.active && repo.github_id !== null && repo.installation_status === "active"
  )

  let guidance = "Checking your workspace repositories…"
  let action
  if (repos.isError) {
    action = <ErrorState error={repos.error} onRetry={() => void repos.refetch()} />
  } else if (reviewable) {
    guidance = `Open a new pull request on ${reviewable.full_name}. The first review will appear here when it runs.`
    const repoPath = reviewable.full_name.split("/").map(encodeURIComponent).join("/")
    action = (
      <a
        className={buttonVariants()}
        href={`https://github.com/${repoPath}/pulls`}
        target="_blank"
        rel="noreferrer"
      >
        View pull requests <ArrowRightIcon />
      </a>
    )
  } else if (repos.data) {
    if (repos.data.length > 0) {
      guidance = "Check the GitHub connection and enable reviews on a repository to get started."
    } else if (canConnect) {
      guidance = "Install the GitHub App or sync an existing installation to add repositories."
    } else if (!organizations.isPending) {
      guidance = can(user?.role, "maintain")
        ? "This workspace does not have a connected repository."
        : "Ask a workspace owner to connect a GitHub repository."
    }
    action = (
      <div className="flex flex-wrap gap-2">
        {canConnect && installUrl && repos.data.length === 0 ? (
          <a className={buttonVariants()} href={installUrl} target="_blank" rel="noreferrer">
            Install GitHub App <ArrowRightIcon />
          </a>
        ) : null}
        <Link className={buttonVariants({ variant: "outline" })} to="/app/repos">
          {can(user?.role, "maintain") ? "Manage repositories" : "View repositories"}
        </Link>
      </div>
    )
  }

  return (
    <Card className="border-l-4 border-l-primary">
      <CardHeader className="grid grid-cols-[auto_1fr] items-start gap-x-4">
        <div className="row-span-2 rounded-lg bg-primary/10 p-2 text-primary">
          <GitPullRequestIcon aria-hidden="true" className="size-5" />
        </div>
        <h2 className="font-heading text-lg font-medium">Run your first review</h2>
        <CardDescription aria-live="polite">{guidance}</CardDescription>
      </CardHeader>
      {action ? <CardContent>{action}</CardContent> : null}
    </Card>
  )
}
