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

skip() {
  message="The hooks of the plugin in $root were skipped, so nothing they add or guard is active: $1"
  echo "$message" >&2
  if [ -n "\${CLAUDE_PLUGIN_ROOT:-}" ]; then
    echo "$message"
  fi
  exit 0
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
  pnpm install --prod --no-frozen-lockfile --dir "$data" >"$data/install.log" 2>&1 &&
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
    install || reason="installing their packages failed. Tell the user. $data/install.log ends with: $(tail -n 3 "$data/install.log")"
    rm -rf "$lock"
  else
    reason="another process was still installing their packages after $wait_seconds seconds."
    tries=$((wait_seconds * 5))
    while [ "$tries" -gt 0 ] && ! installed; do
      sleep 0.2
      tries=$((tries - 1))
    done
  fi
  installed
}

if [ ! -e "$root/node_modules" ]; then
  [ -n "$data" ] || skip "the agent gave no directory to install their packages in."
  reason="their packages are not installed in $data."
  provide || skip "$reason"
  ln -sfn "$data/node_modules" "$root/node_modules" 2>/dev/null
  [ -e "$root/node_modules" ] || skip "$root/node_modules could not be linked to $data/node_modules."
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
