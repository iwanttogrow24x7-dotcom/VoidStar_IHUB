#!/bin/bash
#
# VoidStar · Room Rotation — double-click this file to run the board.
#
# Written for venue day: no terminal knowledge needed, no arguments, and it
# keeps the laptop awake by itself so the board can't freeze for everyone else
# because the host went to sleep.

cd "$(dirname "$0")" || exit 1

PORT="${PORT:-3000}"

bold() { printf '\033[1m%s\033[0m\n' "$1"; }
dim()  { printf '\033[2m%s\033[0m\n' "$1"; }
warn() { printf '\033[33m%s\033[0m\n' "$1"; }
die() {
  printf '\033[31m%s\033[0m\n' "$1"
  echo
  echo "Press any key to close this window."
  read -r -n 1 -s
  exit 1
}

clear
bold "VoidStar · Room Rotation"
echo

# Node is the only prerequisite, and this installs it if it is missing rather
# than sending you off to a website. It goes into .runtime/ inside this folder —
# not into the system — so it needs no admin password, changes nothing else on
# the machine, and disappears if you delete the folder.
RUNTIME="$PWD/.runtime/node"

ensure_node() {
  command -v node > /dev/null 2>&1 && return 0

  # A runtime downloaded on a previous run.
  if [ -x "$RUNTIME/bin/node" ]; then
    PATH="$RUNTIME/bin:$PATH"
    export PATH
    return 0
  fi

  case "$(uname -m)" in
    arm64) arch="darwin-arm64" ;;
    x86_64) arch="darwin-x64" ;;
    *) die "Unsupported processor: $(uname -m). Install Node.js manually from https://nodejs.org" ;;
  esac

  bold "Node.js is not installed — fetching it now."
  dim  "About 40 MB, one time only. It goes in this folder, not into your system."
  echo

  # nodejs.org lists releases newest-first, so the first non-false lts entry is
  # the current LTS. Parsed with grep because there is no Node here yet to parse
  # JSON with — that is the whole problem being solved.
  # The digit after v matters: 'v[0-9.]*' would also match the v in "version".
  version=$(curl -fsSL --max-time 30 https://nodejs.org/dist/index.json 2>/dev/null \
    | tr '}' '\n' | grep -v '"lts":false' | grep -o '"version":"v[0-9][0-9.]*"' \
    | head -1 | grep -o 'v[0-9][0-9.]*' | head -1)
  [ -z "$version" ] && version="v22.11.0"   # last resort if the index is unreachable

  tarball="node-$version-$arch.tar.gz"
  mkdir -p "$RUNTIME" || die "Could not create $RUNTIME"

  curl -fL --progress-bar --max-time 600 "https://nodejs.org/dist/$version/$tarball" -o "/tmp/$tarball" \
    || die "Could not download Node.js. Check your internet connection, or install it from https://nodejs.org"

  tar -xzf "/tmp/$tarball" -C "$RUNTIME" --strip-components=1 \
    || die "Could not unpack Node.js. Delete the .runtime folder and try again."
  rm -f "/tmp/$tarball"

  PATH="$RUNTIME/bin:$PATH"
  export PATH

  command -v node > /dev/null 2>&1 \
    || die "Node.js was downloaded but will not run. Delete the .runtime folder and try again."

  echo
  dim "Installed Node $(node --version) into this folder."
  echo
}

ensure_node

if [ ! -d node_modules ]; then
  dim "First run — installing dependencies. This takes a minute."
  npm install --silent || die "Could not install dependencies. Check your internet connection and try again."
  echo
fi

dim "Preparing the board…"
npm run build --silent > /dev/null || die "Could not build the board. Run 'npm run build' in a terminal to see why."

# Anything already on the port is almost certainly a copy of this script left
# running from earlier — a second one would fail to bind and look like a crash.
if lsof -ti tcp:"$PORT" > /dev/null 2>&1; then
  warn "Something is already running on port $PORT — stopping it first."
  lsof -ti tcp:"$PORT" | xargs kill 2>/dev/null
  sleep 1
fi

# Open the board once the server is actually listening.
( for _ in $(seq 1 40); do
    if curl -fs "http://localhost:$PORT/api/health" > /dev/null 2>&1; then
      open "http://localhost:$PORT"
      break
    fi
    sleep 0.25
  done ) &

echo
bold "Leave this window open for the whole event."
dim  "Closing it, or pressing Ctrl-C, stops the board for everyone."
echo

# caffeinate holds off display and system sleep for as long as the server runs,
# which is the single most common way a live board dies mid-event.
if command -v caffeinate > /dev/null 2>&1; then
  caffeinate -dimsu node server/index.js
else
  warn "Could not keep the laptop awake automatically — turn off sleep in System Settings."
  node server/index.js
fi

echo
echo "The board has stopped. Press any key to close this window."
read -r -n 1 -s
