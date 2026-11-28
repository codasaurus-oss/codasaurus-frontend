import { Badge } from "@/components/ui/badge"
import type { Repo } from "@/lib/api/schemas"

export function RepositoryStatus({
  active,
  installation,
}: {
  active: boolean
  installation: Repo["installation_status"]
}) {
  if (installation === "suspended") {
    return <Badge variant="outline">Suspended by GitHub</Badge>
  }
  if (installation === "removed") {
    return <Badge variant="outline">GitHub App removed</Badge>
  }
  return <Badge variant={active ? "default" : "outline"}>{active ? "Active" : "Paused"}</Badge>
}
