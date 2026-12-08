# Production deployment checklist

This document is a deployment checklist, not a production-ready Compose file. The repository's root `docker-compose.yml` is for local development: it contains development database credentials, publishes PostgreSQL, bind-mounts backend source, and starts the API in watch mode. Do not deploy it unchanged to a public VPS.

## Required deployment layout

- Place the frontend and API behind a TLS-terminating reverse proxy (for example, Nginx or Caddy). Serve only HTTPS publicly.
- Keep PostgreSQL on a private Docker network or private VPS interface. Do not publish port 5432 to the public internet.
- Run the API from a built image with production dependencies and no source-code bind mount or watch-mode command.
- Configure the exact browser frontend origin in `AUTH_ALLOWED_ORIGINS`. Do not use a wildcard when credentials/cookies are enabled.
- Set `NODE_ENV=production`, a strong unique `JWT_SECRET` (at least 32 characters; use a cryptographically random secret), and production database credentials through the VPS secret/environment manager. Never commit real values.
- Confirm refresh cookies are issued with `Secure` behind HTTPS and that proxy forwarding is configured correctly.
- Persist PostgreSQL data in a managed volume and define tested backups, retention, and restore procedures.

## Release procedure

1. Review the target branch and require the backend integration and frontend validation workflows to pass.
2. Build and tag an immutable backend/frontend image from the reviewed commit.
3. Back up the production database and verify that the backup is restorable before a schema change.
4. Run `npx prisma migrate deploy` as a controlled release step against the intended database. Do not use `prisma migrate dev` in production.
5. Deploy the application images, verify health endpoints and sign-in/session refresh, and inspect application logs.
6. Keep a rollback plan for application images. Database rollback must be handled separately; do not assume an application rollback reverses a migration.

## Go-live gate

Do not describe Church-DBS as production-ready until the complete backend integration suite, frontend tests/build, security review, backup-and-restore test, and an actual HTTPS deployment smoke test have passed. This checklist does not claim those steps have been completed.
