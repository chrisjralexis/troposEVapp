#!/bin/sh
# C.9.3.1 (A14): apply Debian security updates to the distroless runtime's package set, at build time.
#
# Why: the distroless base is pinned by digest and rebuilt by Google on its own schedule. When Debian publishes a fix
# (e.g. glibc 2.41-12+deb13u6 for CVE-2026-136270) before distroless is rebuilt, the release would otherwise be blocked
# with no remedy except an exception. This stage runs on a digest-pinned Debian 13 image (the same release as the
# distroless base) and, for EACH package the distroless image already ships (read from its /var/lib/dpkg/status.d):
#   1. asks apt for the candidate version from trixie + trixie-security (archive metadata verified by apt against
#      debian-archive-keyring; `--error-on=any` makes any fetch or signature problem fatal);
#   2. if the candidate is newer than the shipped version, downloads that .deb, extracts it into /patch and writes the
#      matching status.d entry and md5sums, so scanners and SBOM tools see the version actually shipped.
# No package is ADDED: only packages already in the base are updated. Nothing outside usr/, etc/ and var/ may be
# written (the base has merged-usr symlinks for /bin, /lib, /lib64 and /sbin).
# The result is recorded in /etc/tropos-os-patch ("applied: …" or "skipped"); the release dry run refuses "skipped".
#
# OS_PATCH=skip is ONLY for builds where the Debian archive is unreachable (sandboxed development); never for release.
set -eu
OUT=/patch
mkdir -p "$OUT/etc" "$OUT/var/lib/dpkg/status.d"
if [ "${OS_PATCH:-apply}" = "skip" ]; then
  echo "skipped: OS_PATCH=skip (development build; not releasable)" > "$OUT/etc/tropos-os-patch"
  exit 0
fi
[ "${OS_PATCH:-apply}" = "apply" ] || { echo "OS_PATCH must be apply or skip" >&2; exit 2; }

grep -q 'trixie-security' /etc/apt/sources.list.d/debian.sources || { echo "trixie-security is not configured" >&2; exit 1; }
apt-get update --error-on=any >/dev/null

work=$(mktemp -d)
summary=""
for f in /base-status/*; do
  case "$f" in *.md5sums) continue ;; esac
  pkg=$(sed -n 's/^Package: //p' "$f")
  base=$(sed -n 's/^Version: //p' "$f")
  arch=$(sed -n 's/^Architecture: //p' "$f")
  [ -n "$pkg" ] && [ -n "$base" ] || { echo "unreadable status entry $f" >&2; exit 1; }
  cand=$(apt-cache policy "$pkg" | sed -n 's/^ *Candidate: //p')
  if [ -z "$cand" ] || [ "$cand" = "(none)" ]; then echo "no candidate for $pkg in the archive" >&2; exit 1; fi
  if dpkg --compare-versions "$cand" gt "$base"; then
    (cd "$work" && apt-get download --error-on=any "$pkg:$arch=$cand" >/dev/null)
    deb=$(ls "$work"/"${pkg}"_*.deb)
    x="$work/x-$pkg"; mkdir -p "$x"
    dpkg-deb -x "$deb" "$x"
    for top in $(ls -A "$x"); do
      case "$top" in usr|etc|var) ;; *) echo "$pkg ships /$top, which would clash with the base's merged-usr layout" >&2; exit 1 ;; esac
    done
    cp -a "$x"/. "$OUT"/
    dpkg-deb -f "$deb" > "$OUT/var/lib/dpkg/status.d/$pkg"
    dpkg-deb --ctrl-tarfile "$deb" | tar -xO ./md5sums > "$OUT/var/lib/dpkg/status.d/$pkg.md5sums" 2>/dev/null || true
    summary="$summary $pkg $base->$cand;"
    rm -f "$deb"
  fi
done
echo "applied:${summary:- no Debian updates newer than the base}" > "$OUT/etc/tropos-os-patch"
cat "$OUT/etc/tropos-os-patch"
