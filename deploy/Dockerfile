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
# Optional build secret `extra_ca` (a PEM bundle) for build machines behind a TLS-intercepting proxy. Absent in CI and
# release builds; TLS verification is never disabled. Local: docker build --network host --secret id=extra_ca,src=<pem> …
RUN --mount=type=secret,id=extra_ca,required=false \
    if [ -f /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi \
 && npm ci --ignore-scripts \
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
# C.9.1.2: the release scan blocks HIGH/CRITICAL findings. Apply Debian security updates to the base image, and remove
# npm/npx/corepack: the runtime only runs `node`, and npm's bundled dependencies carried most of the findings.
# --error-on=any: an index that cannot be fetched FAILS the build (apt otherwise warns and installs nothing, which would
# ship an unpatched image that looks patched; found by the C.9.1 dry run).
# Packages are fetched over HTTP and verified with Debian's signing keys (the slim image has no CA store). On a build
# machine that only allows HTTPS through a TLS-intercepting proxy, the optional `extra_ca` secret switches the sources to
# HTTPS and trusts that bundle; signatures are verified either way.
# OS_PATCH=skip-local-rehearsal is ONLY for a disposable local rehearsal on a machine that cannot reach Debian. The image
# then records "skipped" in /etc/tropos-os-patch, and the release dry run and publication workflow refuse it.
ARG OS_PATCH=required
RUN --mount=type=secret,id=extra_ca,required=false \
    if [ "$OS_PATCH" = skip-local-rehearsal ]; then echo skipped > /etc/tropos-os-patch; else \
    APT_OPT=""; if [ -f /run/secrets/extra_ca ]; then sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources; APT_OPT="-o Acquire::https::CAInfo=/run/secrets/extra_ca"; fi \
 && apt-get $APT_OPT update --error-on=any && apt-get $APT_OPT upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/* \
 && sed -i 's|https://deb.debian.org|http://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources \
 && echo applied > /etc/tropos-os-patch; fi \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
 && useradd --system --uid 10001 tropos && mkdir -p /data/objects && chown -R tropos /data
USER tropos
EXPOSE 4000 3000 5174 5176
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "services/core-api/dist/server.mjs"]
