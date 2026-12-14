#!/bin/bash
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

if ! vp env --help >/dev/null 2>&1; then
  vp_version="$(sed -nE 's/^ +vite-plus: ([0-9.]+)$/\1/p' "$CLAUDE_PROJECT_DIR/pnpm-workspace.yaml" | head -n 1)"
  curl -fsSL https://vite.plus | VP_VERSION="$vp_version" VP_NODE_MANAGER=no bash >&2
  echo ". \"$HOME/.config/vite-plus/env\"" >>"$CLAUDE_ENV_FILE"
  . "$HOME/.config/vite-plus/env"
fi

cd "$CLAUDE_PROJECT_DIR"
mapfile -t linux_packages <.github/linux-packages.txt
if ! dpkg -s "${linux_packages[@]}" >/dev/null 2>&1; then
  apt-get update -qq >&2
  apt-get install -y -qq "${linux_packages[@]}" >&2
fi
echo "export PATH=\"$CLAUDE_PROJECT_DIR/.pnpm/rust/bin:$HOME/.local/bin:\$PATH:$CLAUDE_PROJECT_DIR/node_modules/.bin\" VP_RUN_CONCURRENCY_LIMIT=2" >>"$CLAUDE_ENV_FILE"
echo "export NODE_COMPILE_CACHE=\"$HOME/.cache/node-compile-cache\" NODE_USE_ENV_PROXY=1 NO_PROXY=\"localhost,127.0.0.1${NO_PROXY:+,$NO_PROXY}\"" >>"$CLAUDE_ENV_FILE"
vp env on >&2
vp install --frozen-lockfile >&2
if [ ! -d node_modules/.vite/task-cache ]; then
  repository="$(git remote get-url origin | sed -E 's#\.git$##; s#.*[/:]([^/]+/[^/]+)$#\1#')"
  artifact="$(gh api "repos/$repository/actions/artifacts?name=vp-cache.tar.zst&per_page=5" --jq '[.artifacts[] | select((.expired | not) and .workflow_run.head_branch == "main" and .workflow_run.head_repository_id == .workflow_run.repository_id)][0].id // empty' 2>/dev/null || true)"
  if [ -n "$artifact" ]; then
    gh api "repos/$repository/actions/artifacts/$artifact/zip" |
      node --input-type=module -e 'import { pipeline } from "node:stream/promises"; import { createZstdDecompress } from "node:zlib"; await pipeline(process.stdin, createZstdDecompress(), process.stdout);' |
      tar -x >&2 || rm -rf node_modules/.vite/task-cache
  fi
fi

settings="$HOME/.claude/settings.json"
[ -s "$settings" ] || echo "{}" >"$settings"
collector="pgrep -x otelcol >/dev/null || [ -z \"\${CLAUDE_CODE_REMOTE_SESSION_ID:-}\" ] || { export OTEL_FILES=\"\$HOME/.claude/otel/\$CLAUDE_CODE_REMOTE_SESSION_ID\"; mkdir -p \"\$OTEL_FILES\"; setsid $CLAUDE_PROJECT_DIR/node_modules/.bin/otelcol --config $CLAUDE_PROJECT_DIR/.github/shared-actions/setup/otelcol.yaml >\"\$OTEL_FILES/collector.log\" 2>&1 </dev/null & }"
keep="[ -d /mnt/project-files ] && [ -n \"\${CLAUDE_CODE_REMOTE_SESSION_ID:-}\" ] && mkdir -p /mnt/project-files/telemetry/claude-code/\$CLAUDE_CODE_REMOTE_SESSION_ID/ && cp \$HOME/.claude/otel/\$CLAUDE_CODE_REMOTE_SESSION_ID/*.jsonl /mnt/project-files/telemetry/claude-code/\$CLAUDE_CODE_REMOTE_SESSION_ID/ || true"
jq --arg start "$collector" --arg stop "$keep" '
  def own($event; $command): [.hooks[$event] // [] | .[] | select((.hooks[0].command // "") | test("otelcol|telemetry/claude-code") | not)] + [{hooks: [{type: "command", command: $command}]}];
  .env += {
    CLAUDE_CODE_ENABLE_TELEMETRY: "1",
    CLAUDE_CODE_ENHANCED_TELEMETRY_BETA: "1",
    OTEL_METRICS_EXPORTER: "otlp",
    OTEL_LOGS_EXPORTER: "otlp",
    OTEL_TRACES_EXPORTER: "otlp",
    OTEL_EXPORTER_OTLP_PROTOCOL: "http/json",
    OTEL_EXPORTER_OTLP_ENDPOINT: "http://127.0.0.1:4318"
  }
  | .hooks.SessionStart = own("SessionStart"; $start)
  | .hooks.Stop = own("Stop"; $stop)
' "$settings" >"$settings.tmp" && mv "$settings.tmp" "$settings"
