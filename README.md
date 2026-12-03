# Church-DBS

A Church Management System with a TypeScript/Express API, PostgreSQL database, Prisma ORM, and a Next.js frontend.

## Frontend quick start

Requirements: Node.js 20.9 or newer and a running backend/database.

1. Configure the backend environment and start PostgreSQL/API as described below.
2. Set `AUTH_ALLOWED_ORIGINS=http://localhost:3001` in the root environment file used by Docker Compose.
3. In `frontend/`, copy `.env.example` to `.env.local`.
4. Install and start the frontend:

   ```sh
   npm install
   npm run dev
   ```

5. Open `http://localhost:3001/login`.

The frontend calls the API at `NEXT_PUBLIC_API_URL` (default `http://localhost:3000/api/v1`). Login and refresh use credentialed requests. Refresh tokens are stored in HttpOnly cookies; access tokens remain in application memory and are not persisted to browser storage.

## Backend quick start

1. Configure PostgreSQL and copy `backend/.env.example` to the backend environment file.
2. Start PostgreSQL with `docker compose up -d db`, or use an existing PostgreSQL instance.
3. From `backend/`, install dependencies and generate/apply the database schema:

   ```sh
   npm ci
   npx prisma generate
   npx prisma migrate deploy
   npm run build
   npm run start:dev
   ```

4. See `documentation/database-migrations.md` before connecting an existing database or applying migrations to data that matters.
5. See `documentation/authentication-sessions.md` for token lifecycle, allowed-origin configuration, and browser security details.
6. See `documentation/production-deployment-checklist.md` before deploying to a VPS; the root Compose file is development-only.

## Current implementation boundary

The current branch includes authenticated dashboard workflows for member records (including status history, transfers and reporting), attendance sessions and marking, finance recording and approval decisions, branch administration, user/role assignment, and scoped role-permission management. These screens use the API and carry the active branch context; backend authorization and integration coverage are maintained separately from frontend component and Playwright tests. The dashboard also provides branch-aware summary and trend data.

Feature coverage and production readiness are different. A passing build or CI run does not establish that every workflow has been manually accepted with real church data, nor does it complete operational deployment. Before production, back up and assess any existing database, verify permission and branch-isolation behavior, test restore procedures, configure HTTPS and strong unique secrets, and use the exact frontend origin allowlist. See the production deployment checklist.
