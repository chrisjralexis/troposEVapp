#!/bin/bash
# Tropos owner launcher for macOS (C.9.6 §18.2). Double-click in Finder (first time: right-click → Open).
# It runs the SAME safe steps as the terminal guide (docs/qa/c9.6-owner-setup-and-testing-guide.md):
#   1. the prerequisite check (looks only; changes nothing),
#   2. if dependencies are missing, `npm ci` from the committed lockfile — only after you type y,
#   3. `npm run demo --open` (synthetic data only), which opens the Experience Centre in your browser.
# It never accepts licences, never uses sudo, never installs other software and never stops programs it did not start.
# Close this window or press Ctrl+C to stop the demo.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Install Node.js 22 LTS from https://nodejs.org, then double-click this file again."
  read -r -p "Press Return to close." _; exit 1
fi
node scripts/preflight.mjs
status=$?
if [ ! -f node_modules/.package-lock.json ]; then
  echo
  read -r -p "Install the project's dependencies now with 'npm ci' (exactly the committed lockfile, a few minutes)? [y/N] " yn
  if [ "$yn" = "y" ] || [ "$yn" = "Y" ]; then npm ci || { read -r -p "npm ci failed (see above). Press Return to close." _; exit 1; }
  else echo "Nothing installed. Run 'npm ci' yourself when ready."; read -r -p "Press Return to close." _; exit 1; fi
  node scripts/preflight.mjs --after-install; status=$?
fi
if [ "$status" -ne 0 ]; then read -r -p "Fix the problems marked ✗ above, then run this again. Press Return to close." _; exit 1; fi
npm run demo -- --open
