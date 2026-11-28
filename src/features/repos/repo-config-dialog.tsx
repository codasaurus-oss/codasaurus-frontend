import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ChevronDownIcon } from "lucide-react"
import { useMemo, useState, type ReactNode } from "react"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/common/confirm-dialog"
import { ErrorState } from "@/components/common/error-state"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { apiFetch } from "@/lib/api/client"
import { queryKeys, repoQueryOptions } from "@/lib/api/queries"
import type { Repo } from "@/lib/api/schemas"
import { formatWhen } from "@/lib/format"

import { RepositoryStatus } from "./repository-status"

type RepoConfigDialogProps = {
  repoId: number
  canEdit: boolean
  onOpenChange: (open: boolean) => void
}

type ConfigCheck = { error: string | null; warning: string | null }

// The backend stores the config string verbatim and accepts any JSON value, so
// only a parse failure blocks saving; a non-object is a non-blocking warning.
function checkConfig(text: string): ConfigCheck {
  if (text.trim() === "") {
    return { error: null, warning: null }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { error: "Config must be valid JSON.", warning: null }
  }
  const isPlainObject =
    typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
  return {
    error: null,
    warning: isPlainObject
      ? null
      : "This is valid JSON but not an object.",
  }
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{children}</span>
    </div>
  )
}

const policySourceLabel = {
  deployment_defaults: "Deployment defaults",
  organization_defaults: "Organization defaults",
  repository: "Repository override",
}

function EffectivePolicy({ preview }: { preview: NonNullable<Repo["effective_policy"]> }) {
  const { policy, sources } = preview
  const conditionCount = policy.quality_gate.conditions.length

  return (
    <details className="mx-4 rounded-md border px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">Effective review policy</summary>
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-2">
        <dt>Review profile</dt>
        <dd className="text-right">
          <span className="capitalize">{policy.strictness}</span>
          <small className="block text-muted-foreground">{policySourceLabel[sources.strictness]}</small>
        </dd>
        <dt>Minimum severity</dt>
        <dd className="text-right capitalize">{policy.severity_floor}</dd>
        <dt>Quality gate</dt>
        <dd className="text-right">
          {policy.quality_gate.block_on_fail ? "Blocking" : "Advisory"}
          <small className="block text-muted-foreground">{policySourceLabel[sources.quality_gate_enforcement]}</small>
        </dd>
        <dt>Gate rules</dt>
        <dd className="text-right">
          {conditionCount}
          <small className="block text-muted-foreground">{policySourceLabel[sources.quality_gate_conditions]}</small>
        </dd>
        <dt>AI reviews</dt>
        <dd className="text-right">{policy.offline ? "Offline" : policy.llm_enabled ? "Allowed" : "Disabled"}</dd>
      </dl>
    </details>
  )
}

function RepoEditor({
  repo,
  active,
  onActiveChange,
  onDeleted,
}: {
  repo: Repo
  active: boolean
  onActiveChange: (active: boolean | null) => void
  onDeleted: () => void
}) {
  const queryClient = useQueryClient()
  const [configText, setConfigText] = useState(repo.config_json ?? "")
  const [branch, setBranch] = useState(repo.default_branch ?? "")
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<unknown>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<unknown>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const { error: configError, warning: configWarning } = useMemo(
    () => checkConfig(configText),
    [configText]
  )
  const configChanged = configText !== (repo.config_json ?? "")
  const activeChanged = active !== repo.active
  const updatedBranch = branch.trim()
  const branchChanged = updatedBranch !== "" && updatedBranch !== repo.default_branch
  const hasChanges = configChanged || activeChanged || branchChanged

  async function save() {
    if (configError || !hasChanges) {
      return
    }
    setSaving(true)
    setSaveError(null)
    try {
      await apiFetch(`/api/repos/${repo.id}`, {
        method: "PUT",
        body: JSON.stringify({
          config_json: configChanged ? configText : undefined,
          active: activeChanged ? active : undefined,
          default_branch: branchChanged ? updatedBranch : undefined,
        }),
      })
      toast.success("Repository updated")
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.repos }),
        queryClient.invalidateQueries({ queryKey: queryKeys.repo(repo.id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.stats }),
      ])
      onActiveChange(null)
    } catch (caught) {
      setSaveError(caught)
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    setDeleting(true)
    setDeleteError(null)
    try {
      await apiFetch(`/api/repos/${repo.id}`, { method: "DELETE" })
      toast.success("Repository deleted")
      onDeleted()
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.repos }),
        queryClient.invalidateQueries({ queryKey: queryKeys.stats }),
      ])
    } catch (caught) {
      setDeleteError(caught)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <Separator />
      <Collapsible defaultOpen className="px-4">
        <CollapsibleTrigger
          className={buttonVariants({
            variant: "ghost",
            size: "sm",
            className: "w-full justify-between",
          })}
        >
          Repository config
          <ChevronDownIcon />
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-2 pt-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="repo-default-branch">Main branch</Label>
            <Input
              id="repo-default-branch"
              aria-label="Main branch"
              value={branch}
              placeholder="main"
              onChange={(event) => setBranch(event.target.value)}
            />
            <span className="text-xs text-muted-foreground">
              Displayed as the repository’s main branch. Pull request reviews
              use the base branch selected on GitHub.
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Optional per-repository JSON used by Codasaurus review rules. This
            is not codasaurus.toml. Leave it empty to use defaults.
          </p>
          <Label htmlFor="repo-config-json">Config JSON</Label>
          <Textarea
            id="repo-config-json"
            aria-label="Config JSON"
            aria-describedby={
              [configError ? "repo-config-error" : null, configWarning ? "repo-config-warning" : null]
                .filter(Boolean)
                .join(" ") || undefined
            }
            className="min-h-40 font-mono text-xs"
            spellCheck={false}
            value={configText}
            aria-invalid={Boolean(configError)}
            onChange={(event) => setConfigText(event.target.value)}
          />
          {configError ? (
            <p id="repo-config-error" role="alert" className="text-xs text-destructive">
              {configError}
            </p>
          ) : null}
          {configWarning ? (
            <p id="repo-config-warning" className="text-xs text-warning">
              {configWarning}
            </p>
          ) : null}
        </CollapsibleContent>
      </Collapsible>
      <div className="flex items-center justify-between gap-2 px-4">
        <Label htmlFor="repo-active">Active</Label>
        <Switch
          id="repo-active"
          checked={active}
          onCheckedChange={onActiveChange}
        />
      </div>
      {saveError ? (
        <div className="px-4">
          <ErrorState error={saveError} />
        </div>
      ) : null}
      {deleteError ? (
        <div className="px-4">
          <ErrorState error={deleteError} />
        </div>
      ) : null}
      <SheetFooter>
        <Button
          onClick={() => void save()}
          disabled={saving || Boolean(configError) || !hasChanges}
        >
          {saving ? "Saving…" : "Save changes"}
        </Button>
        <Button
          variant="destructive"
          onClick={() => setConfirmOpen(true)}
          disabled={deleting}
        >
          Delete repository
        </Button>
      </SheetFooter>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete repository"
        description={`Delete ${repo.full_name} and its local review history? This cannot be undone.`}
        onConfirm={() => void remove()}
        destructive
      />
    </>
  )
}

function RepoConfigDialog({
  repoId,
  canEdit,
  onOpenChange,
}: RepoConfigDialogProps) {
  const repoQuery = useQuery(repoQueryOptions(repoId))
  const [active, setActive] = useState<boolean | null>(null)
  const repo = repoQuery.data
  const effectiveActive = active ?? repo?.active ?? false

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) {
          onOpenChange(false)
        }
      }}
    >
      <SheetContent className="sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{repo?.full_name ?? "Repository"}</SheetTitle>
          <SheetDescription>
            Repository details and review configuration.
          </SheetDescription>
        </SheetHeader>

        {repoQuery.isError ? (
          <div className="px-4">
            <ErrorState
              error={repoQuery.error}
              onRetry={() => void repoQuery.refetch()}
            />
          </div>
        ) : !repo ? (
          <div className="flex flex-col gap-2 px-4">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-3/5" />
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-2 overflow-y-auto px-4 text-sm">
              <Detail label="Visibility">
                <Badge variant={repo.private ? "secondary" : "outline"}>
                  {repo.private ? "Private" : "Public"}
                </Badge>
              </Detail>
              <Detail label="Status">
                <RepositoryStatus active={effectiveActive} installation={repo.installation_status} />
              </Detail>
              <Detail label="Installation">{repo.installation_id}</Detail>
              <Detail label="Updated">{formatWhen(repo.updated_at)}</Detail>
            </div>

            {repo.effective_policy ? <EffectivePolicy preview={repo.effective_policy} /> : null}

            {canEdit ? (
              <RepoEditor
                key={`${repo.id}:${repo.updated_at}`}
                repo={repo}
                active={effectiveActive}
                onActiveChange={setActive}
                onDeleted={() => onOpenChange(false)}
              />
            ) : null}
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

export { RepoConfigDialog }
