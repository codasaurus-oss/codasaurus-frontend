export const baseURL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3123"
export const ownerEmail = process.env.E2E_OWNER_EMAIL ?? "e2e-owner@example.com"
export const ownerPassword =
  process.env.E2E_OWNER_PASSWORD ?? "e2e-owner-password"
export const bootstrapSecret =
  process.env.CODASAURUS_BOOTSTRAP_SECRET ?? "local-e2e-bootstrap-secret"
