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
- An administrator can sign in and reach the dashboard.
- Dashboard module navigation opens the finance route.
- A transaction can be submitted through the finance form and appears as pending.
- Finance requests carry the selected branch header.
- The selected branch remains selected after a page reload in the same browser session.

## Validation boundaries

These browser tests validate the real Next.js pages, routing, session provider, workspace state, forms and browser interactions against a controlled API boundary. They do not replace backend PostgreSQL integration tests. The backend integration suite separately validates authorization, branch isolation, transaction persistence, self-approval prevention, approval, rejection and duplicate-decision handling against PostgreSQL.

CI installs Chromium and runs Playwright after the Vitest component suite, then performs TypeScript validation and a production build.
