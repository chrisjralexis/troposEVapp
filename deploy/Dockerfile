# Tropos staging image: Core API + Operations server + Energy static build.
# TEMPLATE — not built or deployed by CI. No paid infrastructure is provisioned from this repo.
# Build:  docker build -f deploy/Dockerfile -t tropos-staging .
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps ./apps
COPY packages ./packages
COPY services ./services
COPY database ./database
COPY tools ./tools
COPY scripts ./scripts
COPY tsconfig.base.json ./
RUN npm ci --ignore-scripts \
 && npm run build -w tropos-operations -w @tropos/energy

FROM node:22-bookworm-slim
ENV NODE_ENV=production TROPOS_ENV=staging
WORKDIR /app
COPY --from=build /app /app
RUN useradd --system --uid 10001 tropos && chown -R tropos /app
USER tropos
EXPOSE 4000 3000
# One process per container: override CMD for the Operations server
#   (node apps/operations/server.mjs) — see deploy/compose.staging.yml.
CMD ["npm", "run", "start", "-w", "@tropos/core-api"]
