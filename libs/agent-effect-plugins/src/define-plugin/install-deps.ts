/**
 * Path in the plugin where the dependency installing launcher script is written.
 * @hime5 agent-effect-plugins.install-deps.file
 */
export const INSTALL_DEPS_FILE = "hooks/install-deps.sh";

/**
 * Shell launcher that installs the plugin's npm dependencies once into the plugin data folder under
 * a lock, links them into the plugin, then runs the hook script with node.
 * @hime5 agent-effect-plugins.install-deps.script
 */
export const INSTALL_DEPS_SCRIPT = `#!/bin/sh
set -u
root="\${CLAUDE_PLUGIN_ROOT:-\${PLUGIN_ROOT:-$(dirname "$(dirname "$0")")}}"
data="\${CLAUDE_PLUGIN_DATA:-\${PLUGIN_DATA:-}}"
wait_seconds="\${HOOK_DEPS_WAIT_SECONDS:-8}"

installed() {
  [ -d "$data/node_modules" ] && cmp -s "$root/package.json" "$data/installed.json"
}

provide() {
  mkdir -p "$data"
  installed && return 0
  lock="$data/install.lock"
  if [ -d "$lock" ] && [ -n "$(find "$lock" -maxdepth 0 -mmin +3)" ]; then
    rm -rf "$lock"
  fi
  if mkdir "$lock" 2>/dev/null; then
    cp "$root/package.json" "$data/package.json"
    npm install --omit=dev --no-audit --no-fund --no-package-lock --prefix "$data" >/dev/null &&
      cp "$root/package.json" "$data/installed.json"
    rm -rf "$lock"
  else
    tries=$((wait_seconds * 5))
    while [ "$tries" -gt 0 ] && ! installed; do
      sleep 0.2
      tries=$((tries - 1))
    done
  fi
  installed
}

if [ ! -e "$root/node_modules" ]; then
  [ -n "$data" ] || exit 0
  provide || exit 0
  ln -sfn "$data/node_modules" "$root/node_modules" 2>/dev/null
  [ -e "$root/node_modules" ] || exit 0
fi

[ "$#" -gt 0 ] || exit 0
script="$1"
shift
exec node "$@" "$root/hooks/$script"
`;
