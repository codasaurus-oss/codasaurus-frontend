# Real-backend browser E2E

The default Playwright suite (`playwright.config.ts`, `src/tests/e2e`) stubs every
`/api/**` call. It proves UI behavior but would still pass if the backend were
deleted. This suite drives a real browser against the real Rust binary, real
PostgreSQL and Redis, with **no** API mocking.

## What it proves

`src/tests/e2e-real/critical-journey.real.spec.ts` covers the P0 sign-in journey,
`src/tests/e2e-real/workspace-lifecycle.real.spec.ts` covers the P0 workspace
lifecycle, and `src/tests/e2e-real/settings-persistence.real.spec.ts` covers
settings persistence. All three specs depend on step 1; the sign-in journey then asserts:

1. `global-setup.ts` creates the first owner through the real bootstrap path
   (`POST /api/setup/admin` with `x-bootstrap-secret`) on a fresh database. No
   password hash is inserted and no test-only auth bypass is added.
2. Chromium opens the built SPA served by the backend itself, submits the real
   login form and asserts that `POST /api/auth/login` returned 200.
3. It asserts the `codasaurus_session` cookie exists, the authenticated shell
   renders (`Dashboard` heading), and `GET /api/auth/me` reflects that owner.
4. A negative control submits a wrong password, asserts a 401, an error alert,
   and no session cookie.

The workspace lifecycle journey seeds one repository in the bootstrap workspace
with `psql` (a prerequisite, not an auth bypass), signs in through the real form,
creates a second organization with the header's "New organization" dialog, and
asserts that the "Active organization" picker reflects the switch. The
Repositories view then shows the seeded repository in the bootstrap workspace,
shows "No repositories yet" in the new workspace, and shows it again after
switching back with the picker. Every action is driven through the browser; no
`/api/**` route is intercepted.

The settings journey reads `max_warnings` from `GET /api/settings`, changes it
through the "Advanced" tab's "Max warnings" field, asserts the `PUT` returned
200, reloads the page and confirms both the field and a fresh `GET` show the new
value. It then submits `-1`, asserts the `PUT` returned 400 with the validation
alert and that the stored value is unchanged, and finally restores the original
value so the journey is repeatable.

The sign-in spec logs every same-origin HTTP call it makes so a run shows that
real API requests — not stubs — occurred.

## Prerequisites

- PostgreSQL with the schema applied on first boot (the backend runs migrations
  itself) and Redis reachable.
- `cargo build --locked` at the repository root (the binary serves the SPA from
  this submodule's `dist/`).
- `npm run build` in this directory.
- A **disposable** database. Do not point `DATABASE_URL` at a live instance.

Environment variables read by the config:

| Variable | Meaning | Default |
| --- | --- | --- |
| `DATABASE_URL` | Disposable Postgres DSN used by the backend process | required |
| `REDIS_URL` | Redis DSN used by the backend process | required |
| `E2E_BASE_URL` | Origin the browser and backend use | `http://127.0.0.1:3123` |
| `E2E_OWNER_EMAIL` | First owner's email | `e2e-owner@example.com` |
| `E2E_OWNER_PASSWORD` | First owner's password (>=10 chars) | `e2e-owner-password` |
| `CODASAURUS_BOOTSTRAP_SECRET` | One-time first-owner secret (>=16 chars) | `local-e2e-bootstrap-secret` |
| `SKIP_E2E_WEBSERVER` | If set, do not start the backend (for the server-down check) | unset |

The config passes `PUBLIC_URL=http://...` and `CODASAURUS_INSECURE_COOKIES=1` to
the backend so the browser keeps the session cookie over plain HTTP. It never
modifies application source.

## Run locally

```bash
# From the repository root: build the Rust binary and the SPA.
cargo build --locked
cd codasaurus-frontend
npm run build

# Point at a disposable database; the backend creates the schema on boot.
export DATABASE_URL='postgres://codasaurus:<password>@127.0.0.1:55432/codasaurus_e2e_real'
export REDIS_URL='redis://127.0.0.1:6379'

# Playwright starts the backend, waits for /health/ready, seeds the owner and
# runs all three spec files (four tests).
npx playwright test --config playwright.real.config.ts
```

To prove the suite is really exercising a backend, run it with no server:

```bash
SKIP_E2E_WEBSERVER=1 E2E_BASE_URL=http://127.0.0.1:3199 \
  npx playwright test --config playwright.real.config.ts
```

All four tests must fail with `page.goto: net::ERR_CONNECTION_REFUSED`. A green
run with the backend down would mean the suite is still mocked.

## Scope limits

Only local password auth is covered; OIDC/ZITADEL, GitHub sync, review execution
and HTTPS cookie behavior are out of scope here. Existing mocked E2E and Vitest
suites remain unchanged and run separately.
