# Tropos production image: Core API (compiled JavaScript), Operations and Energy web servers.
# One image, one process per container (see deploy/compose.staging.yml). Built and smoke-tested in CI.
#   docker build -f deploy/Dockerfile --build-arg GIT_SHA=$(git rev-parse --short HEAD) -t tropos:<tag> .
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
COPY services ./services
COPY database ./database
COPY tools ./tools
COPY scripts ./scripts
RUN npm ci --ignore-scripts \
 && npm run build -w tropos-operations -w @tropos/energy -w @tropos/transition -w @tropos/core-api \
 && npm prune --omit=dev --ignore-scripts

FROM node:22-bookworm-slim
ARG GIT_SHA=dev
ENV NODE_ENV=production TROPOS_ENV=staging TROPOS_BUILD_SHA=$GIT_SHA MIGRATIONS_DIR=/app/database/migrations
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/database/migrations ./database/migrations
COPY --from=build /app/tools/bff.mjs ./tools/bff.mjs
COPY --from=build /app/services/core-api/package.json ./services/core-api/package.json
COPY --from=build /app/services/core-api/dist ./services/core-api/dist
COPY --from=build /app/apps/operations/package.json /app/apps/operations/server.mjs ./apps/operations/
COPY --from=build /app/apps/operations/dist ./apps/operations/dist
COPY --from=build /app/apps/energy/package.json /app/apps/energy/server.mjs ./apps/energy/
COPY --from=build /app/apps/energy/dist ./apps/energy/dist
# Tropos Transition web app: served only where the transition_mrv capability is approved (off by default).
COPY --from=build /app/apps/transition/package.json /app/apps/transition/server.mjs ./apps/transition/
COPY --from=build /app/apps/transition/dist ./apps/transition/dist
RUN useradd --system --uid 10001 tropos && mkdir -p /data/objects && chown -R tropos /data
USER tropos
EXPOSE 4000 3000 5174 5176
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "services/core-api/dist/server.mjs"]
