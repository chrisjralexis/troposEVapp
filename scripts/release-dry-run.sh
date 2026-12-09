#!/usr/bin/env bash
# C.9.1.2: build, verify, scan and record a release image WITHOUT publishing it. Used by the (inactive) publication
# workflow and runnable locally: scripts/release-dry-run.sh [image-name] [commit-sha] [tag]
# Outputs release-out/: scan report, image SBOM (as shipped), lockfile SBOM, release record. Exit 1 on any failure,
# including a HIGH or CRITICAL vulnerability (fixed or unfixed) not covered by an approved, unexpired exception
# in deploy/trivyignore.yaml.
set -euo pipefail
IMAGE="${1:-tropos-release-dryrun}"
SHA="${2:-$(git rev-parse HEAD)}"
TAG="${3:-dry-run}"
TRIVY="${TRIVY:-aquasec/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb}"
OUT=release-out
mkdir -p "$OUT"
cache="${TRIVY_CACHE_DIR:-$HOME/.cache/trivy}"; mkdir -p "$cache"
# Behind a TLS-intercepting egress proxy (some build sandboxes), pass its CA bundle: TRIVY_EXTRA_CA=/path/ca.pem. TLS
# verification stays ON; the bundle is added to what Trivy trusts. Proxy variables are passed through when set.
extra=()
[ -n "${TRIVY_EXTRA_CA:-}" ] && extra+=(-v "$TRIVY_EXTRA_CA:/etc/ssl/certs/extra-ca.pem:ro" -e SSL_CERT_FILE=/etc/ssl/certs/extra-ca.pem)
[ "${TRIVY_HOST_NETWORK:-}" = 1 ] && extra+=(--network host)   # only for a proxy on the host's loopback (local runs)
for v in HTTPS_PROXY https_proxy HTTP_PROXY http_proxy NO_PROXY no_proxy; do [ -n "${!v:-}" ] && extra+=(-e "$v=${!v}"); done
trivy() { docker run --rm "${extra[@]}" -v /var/run/docker.sock:/var/run/docker.sock -v "$cache:/root/.cache/trivy" -v "$PWD/deploy:/cfg:ro" "$TRIVY" "$@"; }

if [ "${SKIP_BUILD:-}" != 1 ]; then
  build_extra=()
  [ -n "${BUILD_EXTRA_CA:-}" ] && build_extra+=(--network host --secret "id=extra_ca,src=$BUILD_EXTRA_CA")   # local proxy only
  # Proxy settings are Docker's predefined build arguments: used during the build, never stored in the image.
  for v in HTTPS_PROXY https_proxy HTTP_PROXY http_proxy NO_PROXY no_proxy; do [ -n "${!v:-}" ] && build_extra+=(--build-arg "$v=${!v}"); done
  docker build "${build_extra[@]}" -f deploy/Dockerfile --build-arg GIT_SHA="${SHA::12}" \
    --label org.opencontainers.image.revision="$SHA" --label org.opencontainers.image.version="$TAG" \
    -t "$IMAGE:$SHA" -t "$IMAGE:$TAG" .
fi
# A pre-built image (SKIP_BUILD=1) must carry this commit's build SHA: never label an older image as this release.
built=$(docker image inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$IMAGE:$SHA" | sed -n 's/^TROPOS_BUILD_SHA=//p')
[ "$built" = "${SHA::12}" ] || { echo "image $IMAGE:$SHA was built from ${built:-unknown}, not ${SHA::12}: refusing"; exit 1; }
patch=$(docker run --rm --entrypoint cat "$IMAGE:$SHA" /etc/tropos-os-patch 2>/dev/null || echo unknown)
[ "$patch" = applied ] || { echo "image OS security updates: $patch (built with OS_PATCH=skip-local-rehearsal?): not releasable"; exit 1; }
uid=$(docker run --rm --entrypoint id "$IMAGE:$SHA" -u)
[ "$uid" = 10001 ] || { echo "image runs as uid $uid, expected 10001"; exit 1; }
echo "image user: uid $uid (unprivileged)"

# Scan: report everything HIGH/CRITICAL (fixed AND unfixed) to a file, then fail if any remain after approved exceptions.
set +e
trivy image --severity HIGH,CRITICAL --ignorefile /cfg/trivyignore.yaml --format json --quiet "$IMAGE:$SHA" > "$OUT/scan.json"
scan_exit=$?
set -e
[ $scan_exit -eq 0 ] || { echo "trivy failed to scan (exit $scan_exit)"; exit 1; }
node -e "
  const r=require('./$OUT/scan.json'); const v=(r.Results||[]).flatMap(x=>(x.Vulnerabilities||[]).map(y=>({target:x.Target,id:y.VulnerabilityID,pkg:y.PkgName,installed:y.InstalledVersion,fixed:y.FixedVersion||null,severity:y.Severity})));
  require('fs').writeFileSync('$OUT/scan-summary.json', JSON.stringify({ high: v.filter(x=>x.severity==='HIGH').length, critical: v.filter(x=>x.severity==='CRITICAL').length, unfixed: v.filter(x=>!x.fixed).length, findings: v }, null, 2));
  console.log('scan: '+v.length+' HIGH/CRITICAL finding(s) after approved exceptions ('+v.filter(x=>!x.fixed).length+' without a fix)');
  for (const x of v.slice(0,40)) console.log('  '+x.severity+' '+x.id+' '+x.pkg+' '+x.installed+(x.fixed?' → fixed in '+x.fixed:' (no fix yet)')+'  ['+x.target+']');
  process.exit(v.length?1:0);" || { echo 'BLOCKED: HIGH/CRITICAL findings (see release-out/scan-summary.json). Fix, or record an approved, expiring exception in deploy/trivyignore.yaml.'; SCAN_BLOCKED=1; }

trivy image --format cyclonedx --quiet "$IMAGE:$SHA" > "$OUT/sbom-image.cdx.json"
# From the lockfile that `npm ci` installs (no node_modules needed; a clean checkout has none).
npm sbom --sbom-format cyclonedx --omit dev --package-lock-only > "$OUT/sbom-lockfile.cdx.json"
node -e "
  const f=require('fs'),c=require('crypto'),h=(p)=>c.createHash('sha256').update(f.readFileSync(p)).digest('hex');
  const n=(p)=>(JSON.parse(f.readFileSync(p,'utf8')).components||[]).length;
  const img=n('$OUT/sbom-image.cdx.json'), lock=n('$OUT/sbom-lockfile.cdx.json');
  if(!img||!lock){console.error('an SBOM is empty');process.exit(1);}
  const s=JSON.parse(f.readFileSync('$OUT/scan-summary.json','utf8'));
  const r={tag:'$TAG',commit:'$SHA',image:'$IMAGE',imageId:'$(docker image inspect --format '{{.Id}}' "$IMAGE:$SHA")',digest:null,dryRun:true,
    scanner:'$TRIVY',scan:{high:s.high,critical:s.critical,unfixed:s.unfixed,blocked:!!${SCAN_BLOCKED:-0}},
    sbom:{image:{components:img,sha256:h('$OUT/sbom-image.cdx.json')},lockfile:{components:lock,sha256:h('$OUT/sbom-lockfile.cdx.json')}},at:new Date().toISOString()};
  f.writeFileSync('$OUT/release-record.json',JSON.stringify(r,null,2)); console.log(JSON.stringify(r,null,2));"
[ "${SCAN_BLOCKED:-0}" = 1 ] && exit 1
echo "dry run passed: nothing was pushed"
