import type { PluginFile } from "./plugin-file.ts";

/** @hime5 agent-effect-plugins.install-deps.file */
export const INSTALL_DEPS_FILE = "hooks/install-deps.sh";

/** @hime5 agent-effect-plugins.install-deps.patches-directory */
export const INSTALL_PATCHES_DIRECTORY = "hooks/patches";

/** @hime5 agent-effect-plugins.install-deps.installed-patches-directory */
export const INSTALLED_PATCHES_DIRECTORY = "patches";

/** @hime5 agent-effect-plugins.install-deps.dependency-install */
export type DependencyInstall = Readonly<{
  workspace: string;
  patches: readonly PluginFile[];
}>;

export const NO_DEPENDENCY_INSTALL: DependencyInstall = { workspace: "", patches: [] };

/** @hime5 agent-effect-plugins.install-deps.script-head */
const SCRIPT_HEAD = `#!/bin/sh
set -u
root="\${CLAUDE_PLUGIN_ROOT:-\${PLUGIN_ROOT:-$(dirname "$(dirname "$0")")}}"
data="\${CLAUDE_PLUGIN_DATA:-\${PLUGIN_DATA:-}}"
wait_seconds="\${HOOK_DEPS_WAIT_SECONDS:-8}"
export NODE_COMPILE_CACHE="\${NODE_COMPILE_CACHE:-\${data:-$root}/compile-cache}" NODE_USE_ENV_PROXY=1
export NO_PROXY="localhost,127.0.0.1\${NO_PROXY:+,$NO_PROXY}"

inputs() {
  cat "$root/package.json" "$root/${INSTALL_DEPS_FILE}" "$root"/${INSTALL_PATCHES_DIRECTORY}/* 2>/dev/null
}

installed() {
  [ -d "$data/node_modules" ] && inputs | cmp -s - "$data/installed.txt"
}

`;

/** @hime5 agent-effect-plugins.install-deps.script-tail */
const SCRIPT_TAIL = `install() {
  cp "$root/package.json" "$data/package.json"
  workspace > "$data/pnpm-workspace.yaml"
  rm -rf "$data/${INSTALLED_PATCHES_DIRECTORY}"
  if [ -d "$root/${INSTALL_PATCHES_DIRECTORY}" ]; then
    cp -R "$root/${INSTALL_PATCHES_DIRECTORY}" "$data/${INSTALLED_PATCHES_DIRECTORY}"
  fi
  pnpm install --prod --no-frozen-lockfile --dir "$data" >/dev/null &&
    inputs > "$data/installed.txt"
}

provide() {
  mkdir -p "$data"
  installed && return 0
  lock="$data/install.lock"
  if [ -d "$lock" ] && [ -n "$(find "$lock" -maxdepth 0 -mmin +3)" ]; then
    rm -rf "$lock"
  fi
  if mkdir "$lock" 2>/dev/null; then
    install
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

export const installDepsScript = (workspace: string): string => `${SCRIPT_HEAD}workspace() {
  cat <<'PNPM_WORKSPACE'
${workspace}PNPM_WORKSPACE
}

${SCRIPT_TAIL}`;
