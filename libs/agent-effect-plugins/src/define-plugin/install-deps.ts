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
link="$root/node_modules"
wait_seconds="\${HOOK_DEPS_WAIT_SECONDS:-8}"
export NODE_COMPILE_CACHE="\${NODE_COMPILE_CACHE:-\${data:-$root}/compile-cache}" NODE_USE_ENV_PROXY=1
export NO_PROXY="localhost,127.0.0.1\${NO_PROXY:+,$NO_PROXY}"
spent=0
must_run=""
for word in "$@"; do
  [ "$word" = "--must-run" ] && must_run=1
done

inputs() {
  cat "$root/package.json" "$root/${INSTALL_DEPS_FILE}" "$root"/${INSTALL_PATCHES_DIRECTORY}/* 2>/dev/null
}

skip() {
  if [ -n "$must_run" ]; then
    echo "The hooks of the plugin in $root could not start: $1" >&2
    exit 1
  fi
  message="The hooks of the plugin in $root were skipped, so nothing they add or guard is active: $1"
  echo "$message" >&2
  if [ -n "\${CLAUDE_PLUGIN_ROOT:-}" ]; then
    echo "$message"
  fi
  exit 0
}

`;

/** @hime5 agent-effect-plugins.install-deps.script-tail */
const SCRIPT_TAIL = `installed() {
  [ -d "$packages/node_modules" ]
}

install() {
  staging="$data/packages/.staging-$$"
  rm -rf "$staging"
  mkdir -p "$staging"
  cp "$root/package.json" "$staging/package.json"
  workspace > "$staging/pnpm-workspace.yaml"
  if [ -d "$root/${INSTALL_PATCHES_DIRECTORY}" ]; then
    cp -R "$root/${INSTALL_PATCHES_DIRECTORY}" "$staging/${INSTALLED_PATCHES_DIRECTORY}"
  fi
  if pnpm install --prod --no-frozen-lockfile --dir "$staging" >"$data/install.log" 2>&1; then
    installed || mv "$staging" "$packages"
    find "$data/packages" -mindepth 1 -maxdepth 1 -mtime +14 -exec rm -rf {} +
    find "$data/node_modules" -maxdepth 0 -mtime +14 -exec rm -rf {} + 2>/dev/null
  else
    echo "installing their packages failed. Tell the user. It is tried again 5 minutes after the failure. $data/install.log ends with: $(tail -n 3 "$data/install.log")" > "$failed"
  fi
  rm -rf "$staging"
}

abandoned() {
  [ -n "$(find "$lock" -maxdepth 0 -mmin +3 2>/dev/null)" ] && return 0
  holder="$(cat "$lock/pid" 2>/dev/null)"
  [ -n "$holder" ] && ! kill -0 "$holder" 2>/dev/null
}

failed_lately() {
  [ -n "$(find "$failed" -mmin -5 2>/dev/null)" ]
}

provide() {
  installed && return 0
  lock="$packages.lock"
  failed="$packages.failed"
  if ! failed_lately; then
    mkdir -p "$data/packages"
    abandoned && rm -rf "$lock"
    if mkdir "$lock" 2>/dev/null; then
      echo "$$" > "$lock/pid"
      installed || install
      rm -rf "$lock"
    else
      tries=$((wait_seconds * 5))
      while [ "$tries" -gt 0 ] && [ -d "$lock" ] && ! installed; do
        sleep 0.2
        tries=$((tries - 1))
      done
    fi
  fi
  installed && return 0
  reason="another process was still installing their packages after $wait_seconds seconds."
  failed_lately && reason="$(cat "$failed")"
  return 1
}

links_to_data() {
  case "$(readlink "$link" 2>/dev/null)" in
    "$data"/*) [ -n "$data" ] ;;
    *) return 1 ;;
  esac
}

if [ ! -e "$link" ] || links_to_data; then
  [ -n "$data" ] || skip "the agent gave no directory to install their packages in."
  packages="$data/packages/$(inputs | cksum | tr ' ' '-')"
  if [ ! -e "$link" ] || [ "$(readlink "$link")" != "$packages/node_modules" ]; then
    started="$(date +%s)"
    provide || skip "$reason"
    spent=$(($(date +%s) - started))
    if [ -L "$link" ]; then
      ln -sfn "$packages/node_modules" "$link" 2>/dev/null
    else
      ln -sn "$packages/node_modules" "$link" 2>/dev/null
    fi
    [ "$(readlink "$link")" = "$packages/node_modules" ] || skip "$link could not be linked to $packages/node_modules."
  fi
fi

[ "$#" -gt 0 ] || exit 0
script="$1"
shift
left="$#"
while [ "$left" -gt 0 ]; do
  word="$1"
  shift
  left=$((left - 1))
  case "$word" in
    --must-run) ;;
    --within=*)
      millis=$((\${word#--within=} - spent * 1000))
      [ "$millis" -gt 0 ] || millis=1
      set -- "$@" "--process-timeout=\${millis}ms"
      ;;
    *) set -- "$@" "$word" ;;
  esac
done
exec node "$@" "$root/hooks/$script"
`;

export const installDepsScript = (workspace: string): string => `${SCRIPT_HEAD}workspace() {
  cat <<'PNPM_WORKSPACE'
${workspace}PNPM_WORKSPACE
}

${SCRIPT_TAIL}`;
