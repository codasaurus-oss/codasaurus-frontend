import { useMutation, useQuery } from "@tanstack/react-query"
import { useState, type FormEvent } from "react"
import { z } from "zod"

import { ErrorState } from "@/components/common/error-state"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { apiFetch } from "@/lib/api/client"

const githubStateSchema = z.object({
  state: z.enum(["open", "closed", "merged"]),
  draft: z.boolean(),
  mergeable: z.boolean().nullable(),
  head_sha: z.string(),
  review_matches_head: z.boolean().nullable(),
  requested_reviewers: z.array(z.string()),
  can_request_reviewer: z.boolean(),
})
const stateLabels = { open: "Open", closed: "Closed", merged: "Merged" }

export function GithubDetails({ reviewId, pullRequest }: { reviewId: number; pullRequest: string }) {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>PR status</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>GitHub PR status</DialogTitle>
          <DialogDescription>{pullRequest}</DialogDescription>
        </DialogHeader>
        <GithubStatus reviewId={reviewId} />
      </DialogContent>
    </Dialog>
  )
}

function GithubStatus({ reviewId }: { reviewId: number }) {
  const [login, setLogin] = useState("")
  const path = `/api/triage/${reviewId}`
  const status = useQuery({
    queryKey: ["triage", "github", reviewId],
    queryFn: () => apiFetch(`${path}/github`, undefined, githubStateSchema),
    refetchOnMount: "always",
    retry: false,
  })
  const request = useMutation({
    mutationFn: (body: { login: string; head_sha: string }) =>
      apiFetch<null>(`${path}/reviewers`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: async () => {
      setLogin("")
      await status.refetch()
    },
  })

  if (status.isPending) return <p role="status">Loading GitHub status…</p>
  if (!status.data) {
    return <ErrorState error={status.error} onRetry={() => void status.refetch()} />
  }

  const pull = status.data
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const reviewer = login.trim()
    if (reviewer && pull.can_request_reviewer && !status.isError && !status.isFetching && !request.isPending) {
      request.mutate({ login: reviewer, head_sha: pull.head_sha })
    }
  }

  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt className="text-muted-foreground">Pull request</dt>
        <dd>{pull.draft && pull.state === "open" ? "Draft" : stateLabels[pull.state]}</dd>
        <dt className="text-muted-foreground">Reviewed commit</dt>
        <dd>{pull.review_matches_head === null ? "Unavailable" : pull.review_matches_head ? "Current" : "New commits since review"}</dd>
        {pull.state === "open" && pull.mergeable !== true ? (
          <>
            <dt className="text-muted-foreground">Merge conflicts</dt>
            <dd>{pull.mergeable === false ? "Reported by GitHub" : "Check pending"}</dd>
          </>
        ) : null}
        <dt className="text-muted-foreground">Requested reviewers</dt>
        <dd className="min-w-0 wrap-anywhere">
          {pull.requested_reviewers.map((reviewer) => `@${reviewer}`).join(", ") || "None"}
        </dd>
      </dl>
      {status.isError ? <ErrorState error={status.error} /> : null}
      <Button className="w-fit" variant="outline" size="sm" disabled={status.isFetching || request.isPending} onClick={() => void status.refetch()}>
        {status.isFetching ? "Refreshing…" : "Refresh GitHub status"}
      </Button>
      {pull.can_request_reviewer ? (
        <form className="grid gap-2 border-t pt-4" onSubmit={submit}>
          <label htmlFor="triage-reviewer">GitHub username</label>
          <Input id="triage-reviewer" value={login} onChange={(event) => { setLogin(event.target.value); request.reset() }}
            required maxLength={39} autoComplete="off" disabled={request.isPending} />
          <Button className="w-fit" size="sm" type="submit" disabled={!login.trim() || status.isError || status.isFetching || request.isPending}>
            {request.isPending ? "Requesting…" : "Request review"}
          </Button>
        </form>
      ) : null}
      {request.isError ? <ErrorState error={request.error} /> : null}
      {request.isSuccess ? <p role="status">Review requested on GitHub.</p> : null}
    </>
  )
}
