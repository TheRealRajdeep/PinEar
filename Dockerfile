# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# PinEar web app: multi-stage build
#
#   base     -> Node + OpenSSL (Prisma's query engine needs OpenSSL)
#   deps     -> installs node_modules and generates the Prisma client
#   builder  -> runs `next build` with standalone output
#   runner   -> tiny final image: only the traced server files, no dev deps,
#               no source code, runs as a non-root user
# ---------------------------------------------------------------------------

FROM node:22-slim AS base
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# --- deps -------------------------------------------------------------------
# Copy only the files npm needs, so this layer stays cached until
# package.json, the lockfile or the Prisma schema change.
FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

# --- builder ----------------------------------------------------------------
FROM deps AS builder
COPY . .
ENV NEXT_OUTPUT=standalone
RUN npm run build

# --- runner -----------------------------------------------------------------
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 --gid nodejs nextjs

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Numeric IDs so Kubernetes' runAsNonRoot can verify the user
USER 1001:1001
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD node -e "fetch('http://localhost:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
