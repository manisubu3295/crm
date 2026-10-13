# ─── Stage 1: Build ──────────────────────────────────────────
FROM node:22-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# Marketing website (website/dist) — server.ts serves it at the root domain
# alongside the CRM app; it's a separate Vite project with its own deps.
RUN npm ci --prefix website && npm run build --prefix website

# ─── Stage 2: Runner ─────────────────────────────────────────
FROM node:22-alpine AS runner
WORKDIR /app

RUN apk add --no-cache chromium
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --omit=dev

COPY --from=build /app/dist ./dist

# Marketing website build (server.ts serves this at the root domain, resolved
# relative to process.cwd() == /app at runtime)
COPY --from=build /app/website/dist ./website/dist

# Copy SQL migrations (resolved relative to process.cwd() == /app at runtime,
# see server/multitenant/tenant/ensureReady.ts)
COPY server/multitenant/migrations ./dist/multitenant/migrations

RUN mkdir -p /var/tmp/crm-reports

EXPOSE 3000
CMD ["node", "dist/server.js"]
