# First-run setup

## 1. Configure the environment

Copy the root environment example:

```sh
cp .env.example .env
```

Edit `.env` before starting the API. Set a unique `JWT_SECRET` of at least 32 characters (for example, generate one with `openssl rand -base64 48`). Set `RBAC_DEV_ADMIN_EMAIL` and `RBAC_DEV_ADMIN_PASSWORD`; the password must be at least 12 characters and must not be an example placeholder.

## 2. Start PostgreSQL and the API

```sh
docker compose up -d --build
docker compose logs -f backend
```

The API container waits for PostgreSQL's health check, installs the locked dependencies, generates Prisma Client, applies committed migrations and starts the development server. The API listens on `http://localhost:3000`; `GET /health` is a liveness endpoint. Local database and API ports are bound to loopback.

## 3. Seed the administrator and default branch

```sh
docker compose exec backend npm run prisma:seed
```

The seed is safe to re-run to add newly introduced permissions. It creates a default branch only when the database contains no branches. The default is `Main Branch` with code `MAIN`; set `SEED_DEFAULT_BRANCH_NAME` and `SEED_DEFAULT_BRANCH_CODE` to override it.

The seed normalizes the configured administrator email using the same validator as login. If an existing account has a different stored email that normalizes to the configured address, the seed stops rather than silently creating a duplicate administrator. Resolve the stored email before retrying.

## 4. Sign in and create additional branches

Sign in through the frontend at `http://localhost:3001` using the configured administrator credentials. A global administrator with `branches.manage` can create additional branches through the branch-management interface or `POST /api/v1/branches`. Branch-scoped administrators cannot create branches.

## 5. Run the frontend

```sh
cd frontend
cp .env.example .env.local
npm ci
npm run dev
```

Open `http://localhost:3001`. Ensure `AUTH_ALLOWED_ORIGINS` contains the exact frontend origin.

## Production deployment notes

- The default Docker target is a multi-stage production image based on Node 22. The `dev` target is used by Docker Compose.
- The production image does not run migrations. Back up the database and apply migrations as a separate release step.
- Set `NODE_ENV=production`, serve the frontend and API over HTTPS, and configure the exact `AUTH_ALLOWED_ORIGINS`.
- If the API is behind a reverse proxy, configure `TRUST_PROXY` to the actual trusted proxy count. Do not trust arbitrary client-supplied forwarding headers.
- The in-memory login limiter is per process. Use shared rate limiting at the proxy or shared storage when running multiple API instances.
