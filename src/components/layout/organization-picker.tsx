import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { apiFetch } from "@/lib/api/client"
import { organizationsQueryOptions } from "@/lib/api/queries"
import { createdOrganizationSchema } from "@/lib/api/schemas"

const organizationChangedKey = "codasaurus:organization-changed"

function refreshWorkspace() {
  window.location.hash = "#/app/dashboard"
  window.location.reload()
}

function OrganizationPicker() {
  const queryClient = useQueryClient()
  const memberships = useQuery(organizationsQueryOptions)
  const [creating, setCreating] = useState(false)
  const switchOrganization = useMutation({
    mutationFn: (organizationId: string) =>
      apiFetch("/api/organizations/active", {
        method: "PUT",
        body: JSON.stringify({ organization_id: organizationId }),
      }),
    onSuccess: () => {
      queryClient.clear()
      try {
        localStorage.setItem(organizationChangedKey, String(Date.now()))
      } finally {
        refreshWorkspace()
      }
    },
    onError: (error) => toast.error(error.message),
  })
  const createOrganization = useMutation({
    mutationFn: (input: { name: string; slug: string }) =>
      apiFetch("/api/organizations", {
        method: "POST",
        body: JSON.stringify(input),
      }, createdOrganizationSchema),
    onSuccess: async (created) => {
      setCreating(false)
      await memberships.refetch()
      switchOrganization.mutate(created.organization.id)
    },
    onError: (error) => toast.error(error.message),
  })

  useEffect(() => {
    const handleSwitch = (event: StorageEvent) => {
      if (event.key === organizationChangedKey) refreshWorkspace()
    }
    window.addEventListener("storage", handleSwitch)
    return () => window.removeEventListener("storage", handleSwitch)
  }, [])

  if (!memberships.data) return null

  return (
    <div className="flex min-w-0 items-center gap-2">
      <select
        aria-label="Active organization"
        className="h-8 max-w-36 rounded-md border bg-background px-2 text-sm sm:max-w-56"
        value={memberships.data.active_organization_id}
        disabled={switchOrganization.isPending}
        onChange={(event) => switchOrganization.mutate(event.target.value)}
      >
        {memberships.data.organizations.map((organization) => (
          <option key={organization.id} value={organization.id}>{organization.name}</option>
        ))}
      </select>
      <Button size="sm" variant="ghost" onClick={() => setCreating(true)}>New organization</Button>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create organization</DialogTitle></DialogHeader>
          <form className="grid gap-3" onSubmit={(event) => {
            event.preventDefault()
            const fields = new FormData(event.currentTarget)
            createOrganization.mutate({
              name: String(fields.get("name") ?? ""),
              slug: String(fields.get("slug") ?? ""),
            })
          }}>
            <label className="grid gap-1">
              Organization name
              <Input name="name" required maxLength={120} />
            </label>
            <label className="grid gap-1">
              Slug
              <Input name="slug" required maxLength={63} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
            </label>
            <Button type="submit" disabled={createOrganization.isPending}>Create organization</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export { OrganizationPicker }
