# Authentication and refresh-token sessions

## Endpoints

All routes are mounted under `/api/v1/auth`.

- `POST /login` accepts `email` and `password`; returns a short-lived JWT access token and sets the refresh token in an HttpOnly cookie.
- `POST /refresh` reads the refresh cookie, consumes the presented token and returns a new access token while rotating the cookie.
- `POST /logout` revokes a valid refresh cookie when present, then clears it. Missing, malformed, expired or already-revoked cookies still produce a successful logout response.
- `GET /me` requires a bearer access token and returns the authenticated account's ID, email, optional full name, and its role assignments with branch labels. It never returns password hashes or token material.
- `POST /register` remains disabled.

## Token handling

Access tokens are signed with `JWT_SECRET`, use HS256, and identify the user through the JWT subject. Their lifetime is configured with `JWT_EXPIRES_IN` (default `1h`).

Refresh tokens are generated from 48 cryptographically random bytes. The API stores only a SHA-256 hash, never the raw token. The raw token is transported only in the `chms_refresh` cookie, configured as HttpOnly, SameSite=Lax, scoped to `/api/v1/auth`, and Secure when `NODE_ENV=production`. Its lifetime is configured with `REFRESH_TOKEN_TTL_DAYS` (default `30`, allowed range 1–365).

Each login starts a token family. A successful refresh atomically revokes the old token, records the replacement hash, and inserts the new token in the same family. A revoked token presented again is treated as reuse; all still-active tokens in that family are revoked. Concurrent attempts to rotate the same token are treated as reuse as well. Expired tokens are rejected and marked revoked.

## Browser request protection

Cookie-authenticated `/refresh` and `/logout` requests require an `Origin` header whose exact origin is listed in `AUTH_ALLOWED_ORIGINS` (comma-separated, no trailing paths). Requests without an allowed Origin are rejected. Configure the frontend's exact origin before deployment, for example `https://church.example.org`. Do not use a wildcard. The browser must send requests with credentials enabled (`credentials: 'include'`).

Use HTTPS in every non-local environment. The cookie is Secure automatically when `NODE_ENV=production`. If the frontend and API are deployed on different sites, SameSite=Lax will not support cross-site cookie delivery; that deployment requires an explicit review of SameSite=None; Secure, credentialed CORS, and CSRF controls before changing this default.

## Login throttling

Failed logins (HTTP 401) are counted in process memory over a 15-minute window. Defaults are 8 failures per client address and email and 50 failures per client address; the limits can be changed with `LOGIN_MAX_FAILURES_PER_ACCOUNT` and `LOGIN_MAX_FAILURES_PER_IP`. Once a limit is reached, the API returns `429 TOO_MANY_ATTEMPTS` with a `Retry-After` header. A successful login clears the per-account counter. The limiter is bounded and per-process; deployments with multiple API instances should enforce a shared limit at the reverse proxy or in shared storage. Configure `TRUST_PROXY` correctly when the API is behind a reverse proxy.

The login handler also performs a dummy bcrypt comparison when an email is unknown, reducing timing differences that could otherwise help enumerate accounts.

## Browser session handling

The frontend shares an in-flight refresh request within a tab and uses the Web Locks API to serialize refreshes across tabs where supported. This reduces refresh-token reuse caused by React StrictMode, parallel API requests or multiple tabs. When an API request using an access token receives HTTP 401, the client attempts one refresh and retries that request once. If refresh fails, the client clears its session state and requires sign-in.

## Access-token limitation

The access JWT is stateless: logging out revokes the refresh token but does not invalidate an already-issued access token before its expiry. Keep access-token expiry short; immediate access-token revocation would require an additional server-side denylist or session-version check.

## Database migration

Deploy the migration with:

```sh
npm run prisma:migrate:deploy
npm run prisma:generate
npm run build
npm run test:integration
```

Back up an existing database before applying migrations. The refresh-token table is created empty; existing users can continue to sign in and receive a new refresh-token session at their next login.
