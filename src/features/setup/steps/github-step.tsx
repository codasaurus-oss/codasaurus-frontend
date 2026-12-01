import { useState } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { SecretInput, SecretTextarea } from "@/features/setup/secret-field"
import { type SetupStepProps } from "@/features/setup/steps"
import { apiFetch } from "@/lib/api/client"
import { setupResultSchema } from "@/lib/api/schemas"

type GithubStepProps = SetupStepProps & {
  installUrl?: string | null
  publicUrl: string
  onSaved: () => void
}

// Mirrors the server's is_local_url (src/api/setup.rs) so the manifest button
// is gated on the same rule that decides the callback URL GitHub receives.
function isLocalUrl(url: string) {
  const lower = url.toLowerCase()
  return (
    lower.startsWith("http://localhost") ||
    lower.startsWith("http://127.") ||
    lower.startsWith("http://[::1]") ||
    lower.includes("://localhost:")
  )
}

function GithubStep({
  complete,
  installUrl,
  publicUrl,
  onComplete,
  onSaved,
}: GithubStepProps) {
  const [appId, setAppId] = useState("")
  const [organization, setOrganization] = useState("")
  const [privateKey, setPrivateKey] = useState("")
  const [webhookSecret, setWebhookSecret] = useState("")
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const localhost = isLocalUrl(publicUrl)
  const org = organization.trim()
  const invalidOrg = Boolean(org) && !/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(org)

  async function saveManual() {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const body: Record<string, string> = {
        app_id: appId.trim(),
        private_key: privateKey.trim(),
        webhook_secret: webhookSecret.trim(),
      }
      const result = await apiFetch(
        "/api/setup/github",
        { method: "POST", body: JSON.stringify(body) },
        setupResultSchema
      )
      setMessage(
        result.message ??
          "GitHub App credentials verified. Set them in the server environment and restart Codasaurus."
      )
      onSaved()
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not verify the GitHub App credentials."
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Tabs defaultValue="manifest">
        <TabsList>
          <TabsTrigger value="manifest">Manifest</TabsTrigger>
          <TabsTrigger value="manual">Manual</TabsTrigger>
        </TabsList>
        <TabsContent value="manifest" className="flex flex-col gap-4 pt-2">
          <p className="text-sm text-muted-foreground">
            GitHub creates the app from a manifest and returns here when it is
            done. You will leave this page for a moment.
          </p>
          <Field>
            <FieldTitle>Public URL</FieldTitle>
            <p className="font-mono text-sm break-all">{publicUrl}</p>
            <FieldDescription>
              PUBLIC_URL is deployment-owned. Set it in the server environment
              and restart Codasaurus. GitHub uses it for webhook and callback
              URLs.
            </FieldDescription>
          </Field>
          {localhost ? (
            <Alert>
              <AlertTitle>Localhost URL</AlertTitle>
              <AlertDescription>
                PUBLIC_URL points at localhost, which GitHub cannot reach. Set
                PUBLIC_URL to a public HTTPS URL in the server environment and
                restart Codasaurus, or use the Manual tab.
              </AlertDescription>
            </Alert>
          ) : null}
          <Field>
            <FieldLabel htmlFor="setup-github-org">GitHub organization (optional)</FieldLabel>
            <Input
              id="setup-github-org"
              value={organization}
              onChange={(event) => setOrganization(event.target.value)}
              aria-invalid={invalidOrg}
            />
            <FieldDescription>
              Enter the organization that owns the repositories you want to review.
              Leave blank for repositories on your personal account.
              {invalidOrg ? " Enter a valid GitHub organization login." : ""}
            </FieldDescription>
          </Field>
          <Button
            disabled={localhost || invalidOrg}
            onClick={() => {
              const manifest = new URL("/api/setup/github/manifest-page", publicUrl)
              if (org) manifest.searchParams.set("org", org)
              window.location.href = manifest.href
            }}
          >
            Create app with GitHub
          </Button>
        </TabsContent>
        <TabsContent value="manual" className="flex flex-col gap-4 pt-2">
          <p className="text-sm text-muted-foreground">
            Verified credentials are not saved here. Add them to the server
            environment and restart Codasaurus.
          </p>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="setup-github-app-id">App ID</FieldLabel>
              <Input
                id="setup-github-app-id"
                value={appId}
                onChange={(event) => setAppId(event.target.value)}
              />
            </Field>
            <Field>
              <SecretTextarea
                id="setup-github-private-key"
                label="Private key"
                className="field-sizing-fixed h-40 max-h-40 resize-y overflow-y-auto font-mono text-xs"
                rows={6}
                value={privateKey}
                onChange={setPrivateKey}
              />
              <FieldDescription>
                The PEM private key shown on the GitHub App settings page.
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="setup-github-webhook-secret">
                Webhook secret
              </FieldLabel>
              <SecretInput
                id="setup-github-webhook-secret"
                label="Webhook secret"
                value={webhookSecret}
                onChange={setWebhookSecret}
              />
            </Field>
          </FieldGroup>
          <Button onClick={() => void saveManual()} disabled={busy}>
            {busy ? "Verifying…" : "Verify credentials"}
          </Button>
        </TabsContent>
      </Tabs>

      {installUrl || complete ? (
        <div className="flex flex-wrap gap-2">
          {installUrl ? (
            <Button
              variant="outline"
              render={
                <a href={installUrl} target="_blank" rel="noreferrer" />
              }
            >
              Install the app on GitHub
            </Button>
          ) : null}
          {complete ? <Button onClick={onComplete}>Continue</Button> : null}
        </div>
      ) : null}

      {message ? (
        <Alert>
          <AlertTitle>GitHub App</AlertTitle>
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      ) : null}
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Could not verify the GitHub App</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </>
  )
}

export { GithubStep }
