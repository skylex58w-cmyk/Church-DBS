# syntax=docker/dockerfile:1

# Node 22 is a supported LTS line; Debian provides the OpenSSL libraries Prisma needs.
FROM node:22-bookworm-slim AS base
WORKDIR /usr/src/app
RUN apt-get update -y \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package*.json ./
RUN npm ci

FROM deps AS dev
COPY . .
CMD ["npm", "run", "start:dev"]

FROM deps AS build
COPY . .
RUN npx prisma generate && npm run build

FROM base AS production
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /usr/src/app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /usr/src/app/dist ./dist
USER node
EXPOSE 3000
# Apply database migrations as a separate release step.
CMD ["node", "dist/main.js"]
