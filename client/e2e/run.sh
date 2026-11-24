#!/usr/bin/env bash
# End-to-end checks: the production build of the app against the local Supabase stand-in
# (server/local/stand-in.mjs), driven with curl like a browser without JavaScript.
# Needs bash and curl (on Windows, Git Bash), and `npm ci` in both client/ and server/.
#
# Usage, from client/:  npm run test:e2e [-- --no-build] [-- e2e/checks/3-my-health.sh ...]
# The checks build on each other (accounts, bookings…): run a single file only with the ones before it.
# Output (pages, cookies, logs) goes to e2e/out/.
set -u
export MSYS_NO_PATHCONV=1 # Git Bash: don't rewrite /paths in curl arguments
native() { if pwd -W >/dev/null 2>&1; then pwd -W; else pwd; fi; } # a path node.exe understands
E2E="$(cd "$(dirname "$0")" && native)"
CLIENT="$(cd "$E2E/.." && native)"
SERVER="$(cd "$CLIENT/../server" && native)"
OUT="$E2E/out"
BUILD=1
if [ "${1:-}" = "--no-build" ]; then BUILD=0; shift; fi
CHECKS=("$@")
[ ${#CHECKS[@]} -eq 0 ] && CHECKS=("$E2E"/checks/*.sh)
APP=3456
SB=54397 # not the demo's port, so the checks can run while the demo is up

rm -rf "$OUT" && mkdir -p "$OUT"
cd "$CLIENT" || exit 1
if [ $BUILD = 1 ]; then
  npm run build >"$OUT/build.log" 2>&1 || { echo "BUILD FAILED"; tail -20 "$OUT/build.log"; exit 1; }
fi

node "$SERVER/local/stand-in.mjs" --port $SB --admin admin@example.com --setup "$E2E/setup.sql" >"$OUT/supabase.log" 2>&1 &
SB_PID=$!
SUPABASE_URL="http://127.0.0.1:$SB" SUPABASE_ANON_KEY="fake-anon-key" SUPABASE_SERVICE_ROLE_KEY="" \
  VITE_SUPABASE_URL="" VITE_SUPABASE_ANON_KEY="" PORT=$APP \
  ANTHROPIC_API_KEY="fake-anthropic-key" ANTHROPIC_BASE_URL="http://127.0.0.1:$SB" \
  node node_modules/@react-router/serve/bin.js ./build/server/index.js >"$OUT/app.log" 2>&1 &
APP_PID=$!
trap 'kill $APP_PID $SB_PID 2>/dev/null' EXIT

curl -s -o "$OUT/discard.out" --retry 120 --retry-connrefused --retry-delay 1 "http://127.0.0.1:$SB/health" ||
  { echo "THE STAND-IN DID NOT START"; cat "$OUT/supabase.log"; exit 1; }
curl -s -o "$OUT/discard.out" --retry 30 --retry-connrefused --retry-delay 1 "http://127.0.0.1:$APP/" ||
  { echo "THE APP DID NOT START"; cat "$OUT/app.log"; exit 1; }

# ------------------------------------------------------------------ helpers for the checks
BASE="http://127.0.0.1:$APP"
pass=0
fail=0
JAR="$OUT/jar-default.txt"
check() { if [ "$2" = "0" ]; then echo "PASS  $1"; pass=$((pass + 1)); else echo "FAIL  $1"; fail=$((fail + 1)); fi; }
# req METHOD PATH [curl options]: the response goes to $OUT/last.headers and $OUT/last.body
req() { local method=$1 path=$2; shift 2; curl -s -X "$method" -D "$OUT/last.headers" -o "$OUT/last.body" -b "$JAR" -c "$JAR" "$@" "$BASE$path"; }
status() { head -1 "$OUT/last.headers" | awk '{print $2}'; }
header() { grep -i "^$1:" "$OUT/last.headers" | head -1 | cut -d' ' -f2- | tr -d '\r'; }
body_has() { grep -q -- "$1" "$OUT/last.body"; echo $?; }
body_lacks() { grep -q -- "$1" "$OUT/last.body"; [ $? -ne 0 ]; echo $?; }
is() { [ "$1" = "$2" ]; echo $?; }
sign_in() { # email (password: right-password); each account keeps its own cookie jar
  JAR="$OUT/jar-$1.txt"
  rm -f "$JAR"
  req POST /auth --data-urlencode mode=signin --data-urlencode "email=$1" --data-urlencode password=right-password
}
as_visitor() { JAR="$OUT/jar-visitor.txt"; rm -f "$JAR"; }
# Follows the sign-up confirmation link the stand-in "sent" to this address. Use the cookie jar
# that signed up: the link only works in the browser that asked for it.
confirm_signup() { # email
  req GET "$(grep "^MAIL to=$1 subject=\"Confirm your signup\"" "$OUT/supabase.log" | tail -1 | sed 's/.*link=//; s#^http://[^/]*##')"
}

for file in "${CHECKS[@]}"; do
  echo "=== $(basename "$file")"
  # shellcheck source=/dev/null
  source "$file"
done

echo "--- Results: $pass passed, $fail failed"
# Refusals the checks provoke on purpose show up here too (duplicate requests, impossible steps).
grep -iE "error|warn" "$OUT/app.log" | grep -v '^GET \|^POST ' | head -10
grep "^ERROR" "$OUT/supabase.log" | head -10
[ $fail -eq 0 ]
