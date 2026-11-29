import { useQuery } from "@tanstack/react-query"
import { ArrowUpRightIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"

import { EmptyState } from "@/components/common/empty-state"
import { ErrorState } from "@/components/common/error-state"
import { LoadingState } from "@/components/common/loading-state"
import { reviewStatusTone, StatusBadge } from "@/components/common/status-badge"
import { PageHeader } from "@/components/layout/page-header"
import { Button, buttonVariants } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { GithubDetails } from "@/features/triage/github-details"
import { reposQueryOptions, triageQueryOptions } from "@/lib/api/queries"
import { formatWhen } from "@/lib/format"

const pageSize = 25
const states = [
  { label: "All review states", value: "" },
  { label: "Needs attention", value: "needs_attention" },
  { label: "In progress", value: "in_progress" },
  { label: "Review passed", value: "reviewed" },
  { label: "Other", value: "other" },
]

function statusLabel(status: string) {
  switch (status) {
    case "pending": return "Review pending"
    case "running": return "Review running"
    case "passed": return "Review passed"
    case "failed": return "Review failed"
    case "error": return "Review error"
    default: return status
  }
}

export default function TriageRoute() {
  const [repo, setRepo] = useState("")
  const [state, setState] = useState("")
  const [page, setPage] = useState(0)
  const repositories = useQuery(reposQueryOptions)
  const results = useQuery(triageQueryOptions(repo, state, page * pageSize, pageSize))
  const repoItems = [
    { label: "All repositories", value: "" },
    ...(repositories.data ?? []).map((item) => ({ label: item.full_name, value: String(item.id) })),
  ]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Triage"
        description="Latest Codasaurus review per pull request from the past 30 days."
      />
      <div className="flex flex-wrap gap-2">
        <Select items={repoItems} value={repo} onValueChange={(value) => { setRepo(value ?? ""); setPage(0) }}>
          <SelectTrigger aria-label="Repository"><SelectValue /></SelectTrigger>
          <SelectContent>
            {repoItems.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select items={states} value={state} onValueChange={(value) => { setState(value ?? ""); setPage(0) }}>
          <SelectTrigger aria-label="Review state"><SelectValue /></SelectTrigger>
          <SelectContent>
            {states.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {repositories.isError ? (
        <ErrorState error={repositories.error} onRetry={() => void repositories.refetch()} />
      ) : null}
      {results.isPending ? <LoadingState rows={5} /> : results.isError ? (
        <ErrorState error={results.error} onRetry={() => void results.refetch()} />
      ) : results.data.reviews.length === 0 ? (
        <EmptyState
          title={repo || state ? "No matching reviews" : "No recent reviews"}
          description={repo || state ? "Try another repository or review state." : "Pull requests appear here after Codasaurus records a review."}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Pull request</TableHead>
                <TableHead>Latest review</TableHead>
                <TableHead>Review created</TableHead>
                <TableHead><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {results.data.reviews.map((review) => (
                <TableRow key={review.id}>
                  <TableCell>
                    <Link className="inline-flex items-center gap-1 font-medium hover:underline" to={`/app/reviews/${review.id}`}>
                      {review.pr_title || `Pull request #${review.pr_number}`} <ArrowUpRightIcon aria-hidden="true" className="size-3.5 shrink-0" />
                    </Link>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {review.repo_full_name} #{review.pr_number}{review.pr_author ? ` · ${review.pr_author}` : ""}
                    </p>
                  </TableCell>
                  <TableCell><StatusBadge label={statusLabel(review.status)} tone={reviewStatusTone(review.status)} /></TableCell>
                  <TableCell className="text-muted-foreground">{formatWhen(review.created_at)}</TableCell>
                  <TableCell className="space-x-2 text-right">
                    <GithubDetails reviewId={review.id} pullRequest={`${review.repo_full_name} #${review.pr_number}`} />
                    <a
                      className={buttonVariants({ variant: "ghost", size: "sm" })}
                      aria-label={`Open ${review.repo_full_name} pull request #${review.pr_number} on GitHub`}
                      href={`https://github.com/${review.repo_full_name.split("/").map(encodeURIComponent).join("/")}/pull/${review.pr_number}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      GitHub <ArrowUpRightIcon aria-hidden="true" />
                    </a>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {page > 0 || results.data?.has_more ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="text-sm text-muted-foreground">Page {page + 1}</span>
          <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
          <Button variant="outline" disabled={!results.data?.has_more} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      ) : null}
    </div>
  )
}
