# Frontend browser testing

The frontend uses Playwright for browser-level regression checks in addition to Vitest component tests.

## Run locally

From the `frontend` directory:

```bash
npm ci
npx playwright install chromium
npm run test:e2e
```

Playwright starts the Next.js development server on port 3001. The test suite intercepts the configured API origin and supplies deterministic API responses; it does not write to a live church database.

## Current browser scenarios

- A visitor without a restored session is redirected from a protected dashboard route to sign-in.
- An administrator can sign in, navigate dashboard modules, record a finance transaction and retain branch selection after reload.
- Member directory and attendance pages load branch-scoped data and refresh when the active branch changes.
- An administrator can create an attendance session, mark a member's attendance status, save it and verify the submitted record payload and branch header.
- An administrator can create a user account, assign a branch role and grant a branch-specific permission; the tests verify submitted payloads and branch headers.

## Validation boundaries

These browser tests exercise the real Next.js pages, routing, session provider, workspace state, forms and browser interactions against a controlled API boundary. API responses are deliberately mocked, so the tests do not establish database persistence or backend authorization. The backend integration suite separately validates authorization, branch isolation, transaction persistence, attendance behavior, role assignment and permission delegation against PostgreSQL.

CI installs Chromium and runs Playwright after the Vitest component suite, then performs TypeScript validation and a production build.
