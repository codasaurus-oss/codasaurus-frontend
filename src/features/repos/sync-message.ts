import type { SyncResult } from "@/lib/api/schemas"

export function syncMessage({ synced, reason }: SyncResult) {
  const syncedLabel = `Synced ${synced} ${synced === 1 ? "repository" : "repositories"}`
  switch (reason) {
    case "no_installations":
      return "GitHub returned no installations. Install the app on the account or organization that owns the repositories."
    case "no_repositories":
      return "The app is installed, but GitHub returned no accessible repositories. Check the repository selection on GitHub."
    case "installations_unavailable":
      return "Could not access a GitHub installation. Check whether the installation is suspended or requires organization approval."
    case "partial_sync":
      return `${syncedLabel}. Some GitHub installations or pages were unavailable.`
    case "repository_conflict":
      return `${syncedLabel}. Some repositories conflict with an existing GitHub connection. Review their names and installations before retrying.`
    default:
      return synced === 0
        ? "No repositories were found. Install the GitHub App to connect one."
        : syncedLabel
  }
}
