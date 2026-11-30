import { baseURL, bootstrapSecret, ownerEmail, ownerPassword } from "./env.ts"

const READY_TIMEOUT_MS = 20_000
const POLL_INTERVAL_MS = 500

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitForBackend() {
  const deadline = Date.now() + READY_TIMEOUT_MS
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseURL}/health/ready`)
      if (response.ok) {
        return true
      }
    } catch {
      // The server has not started listening yet.
    }
    await sleep(POLL_INTERVAL_MS)
  }
  return false
}

async function ownerExists() {
  const response = await fetch(`${baseURL}/api/setup/status`)
  if (!response.ok) {
    return false
  }
  const status = (await response.json()) as { admin?: boolean }
  return status.admin === true
}

async function createOwner() {
  const response = await fetch(`${baseURL}/api/setup/admin`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-bootstrap-secret": bootstrapSecret,
    },
    body: JSON.stringify({ email: ownerEmail, password: ownerPassword }),
  })
  if (!response.ok) {
    throw new Error(`first owner setup failed with status ${response.status}`)
  }
}

export default async function globalSetup() {
  if (!(await waitForBackend())) {
    console.warn(`backend unreachable at ${baseURL}`)
    return
  }
  if (await ownerExists()) {
    return
  }
  await createOwner()
}
