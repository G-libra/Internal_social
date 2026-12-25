# Build context = repository root:  docker build -f apps/api/Dockerfile .
FROM node:26-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates postgresql-client && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
COPY apps/api/package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --ignore-scripts; else npm install --ignore-scripts; fi
COPY apps/api/ ./
RUN sh scripts/bootstrap-migrations.sh && npx prisma generate && npm run build

# Full toolchain (seed script, tests): docker build --target tools
FROM build AS tools
COPY deploy/db /app/deploy/db
CMD ["npm", "run", "seed"]

FROM build AS prune
RUN npm prune --omit=dev && npx prisma generate

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=prune --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --chown=node:node deploy/db /app/deploy/db

COPY --chown=node:node apps/api/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

# Normalize Windows line endings and ensure executable permissions
RUN sed -i 's/\r$//' /usr/local/bin/docker-entrypoint.sh \
    && chmod 0755 /usr/local/bin/docker-entrypoint.sh

USER node
EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 CMD node -e "fetch('http://127.0.0.1:4000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/bin/sh", "/usr/local/bin/docker-entrypoint.sh"]
CMD ["start"]
