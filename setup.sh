#!/bin/sh
# Sets up an AskStage checkout or worktree, locally and on CI.
#
#   ./setup.sh [--ci]
#   --ci          as CI runs it, also when CI is set: bun install --frozen-lockfile
#
# It installs no tool: Node and Bun come from the developer's machine or from the CI action.
set -eu
cd "$(dirname "$0")"

NODE_MINIMUM=24.22.1

fail() {
  echo "setup: $*" >&2
  exit 1
}

check_toolchain() {
  command -v node >/dev/null 2>&1 ||
    fail "Node $NODE_MINIMUM or later is required; with Volta, the checkout's pin applies"
  node -e '
    const need = process.argv[1].split(".").map(Number);
    const have = process.versions.node.split(".").map(Number);
    const i = need.findIndex((n, k) => have[k] !== n);
    process.exit(i === -1 || have[i] > need[i] ? 0 : 1);
  ' "$NODE_MINIMUM" || fail "Node $(node --version) is older than $NODE_MINIMUM"
  bun_wanted=$(node -p 'require("./package.json").packageManager.replace(/^bun@/, "")')
  command -v bun >/dev/null 2>&1 || fail "Bun $bun_wanted is required (package.json packageManager)"
  bun_found=$(bun --version)
  [ "$bun_found" = "$bun_wanted" ] ||
    fail "Bun $bun_found found, $bun_wanted required (package.json packageManager)"
  echo "setup: Node $(node --version), Bun $bun_found"
}


main() {
  ci=0
  if [ -n "${CI:-}" ]; then ci=1; fi
  for arg in "$@"; do
    case $arg in
      --ci) ci=1 ;;
      *) fail "unknown option '$arg' (use --ci)" ;;
    esac
  done
  check_toolchain
  if [ "$ci" = 1 ]; then bun install --frozen-lockfile; else bun install; fi
}

main "$@"
