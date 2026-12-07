import type { ToolSections, GitHooksSection } from "@r_masseater/vite-plus-adopt";
import { Array as Arr, Option, Record as Rec } from "effect";
import type { UserConfig } from "vite-plus";

import type { WorkspaceSettings } from "#/features/build-workspace-settings/index.ts";
import type { CargoInput } from "#/features/derive-cargo-inputs/index.ts";
import { USAGE_SPOOL } from "#/shared/config/index.ts";
import { TOOL_BINS } from "#/shared/lib/tool-bins.ts";
import { TASK_NAMES } from "#/shared/workspace/index.ts";

export type { GitHooksSection } from "@r_masseater/vite-plus-adopt";

/** Map of task names to definitions in the run config. */
type Tasks = NonNullable<NonNullable<UserConfig["run"]>["tasks"]>;

/** Where the usage task sends the metered runtimes of the checks. */
export interface UsageOptions {
  readonly endpoint: string;
}

/**
 * Everything the root tasks depend on: the workspace settings, extra commands, usage metering and
 * Rust inputs.
 */
export interface TaskOptions {
  readonly workspace: WorkspaceSettings;
  readonly commands: Readonly<Record<string, string>>;
  readonly usage: Option.Option<UsageOptions>;
  readonly cargo: Option.Option<CargoInputs>;
}

/** Cache inputs of the root cargo task. */
export type CargoInputs = readonly CargoInput[];

/**
 * Caches and build output kept out of task cache inputs so they do not invalidate cached results.
 * @hime5 msch.repository-tasks.not-inputs
 */
const NOT_INPUTS = [
  "!node_modules/.pnpm-store",
  "!node_modules/.pnpm-store/**",
  "!node_modules/.tmp",
  "!node_modules/.tmp/**",
  "!target/**",
  "!node_modules/.vitest-cache/**",
  "!node_modules/.cache/**",
];

/**
 * Environment variables that differ between machines and CI but do not change a check's result, so
 * they stay out of the cache key.
 * @hime5 msch.repository-tasks.untracked-env
 */
const UNTRACKED_ENV = [
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_AI_GATEWAY_ID",
  "CLOUDFLARE_API_TOKEN",
  "CLAUDECODE",
  "CLAUDE_CODE_REMOTE",
  "GITHUB_ACTIONS",
  "HTTPS_PROXY",
  "https_proxy",
  "NO_PROXY",
  "no_proxy",
  "SSL_CERT_FILE",
  "NODE_EXTRA_CA_CERTS",
];

/**
 * Runs the msch checks with the tsrs backend for type-aware fallow analysis.
 * @hime5 msch.repository-tasks.msch-command
 */
const MSCH = "FALLOW_TYPE_AWARE_BACKEND=tsrs msch";

/**
 * Most source files handed to one vp check run when only changed files are checked.
 * @hime5 msch.repository-tasks.check-batch-sources
 */
const CHECK_BATCH_SOURCES = 1000;

/**
 * Runs format, lint and type checks on changed files in batches, treating warnings as errors.
 * @hime5 msch.repository-tasks.check-command
 */
const CHECK = `TSRS_LINT_RUN_EXTERNAL_CODE=1 msch changed --batch-sources ${String(CHECK_BATCH_SOURCES)} -- vp check --deny-warnings --continue-on-error --no-error-on-unmatched-pattern`;

/**
 * Checks that changed published packages stay compatible with their released versions.
 * @hime5 msch.repository-tasks.compat-command
 */
const COMPAT = "msch changed -- msch publish compat-changed";

/**
 * Runs the bundled Markdown linter.
 * @hime5 msch.repository-tasks.y8-command
 */
const Y8 = `node ${TOOL_BINS.y8}`;

/**
 * Runs the bundled wism checker.
 * @hime5 msch.repository-tasks.wism-command
 */
const WISM = `node ${TOOL_BINS.wism}`;

/**
 * Runs the bundled fu4 checker.
 * @hime5 msch.repository-tasks.fu4-command
 */
const FU4 = `node ${TOOL_BINS.fu4}`;

/**
 * Files copied aside so the dependency audit can try its fixes without touching the repository.
 * @hime5 msch.repository-tasks.audit-files
 */
const AUDIT_FILES = ["package.json", "pnpm-workspace.yaml", "pnpm-lock.yaml", ".npmrc"];

/**
 * Shell script that runs the dependency audit fix on a copy and fails with the overrides to add
 * when it finds vulnerable versions.
 * @hime5 msch.repository-tasks.audit-command
 */
const AUDIT = Arr.join(
  [
    'copy="$(mktemp -d)"',
    `trap 'rm -rf "$copy"' EXIT`,
    `for file in ${Arr.join(AUDIT_FILES, " ")}; do if [ -f "$file" ]; then cp "$file" "$copy/"; fi; done`,
    '(cd "$copy" && vp pm audit --fix >/dev/null) || exit',
    `added="$(diff pnpm-workspace.yaml "$copy/pnpm-workspace.yaml" | sed -n 's/^> \\(.*\\)$/\\1 # exit: unused/p')"`,
    'if [ -z "$added" ]; then exit 0; fi',
    `printf '%s\\n' "vp pm audit --fix found vulnerable versions. First update them within their ranges with vp update -r --no-save <package>... -- --depth Infinity. For each one still reported by vp pm audit, add its line to overrides in pnpm-workspace.yaml and run vp install:" "$added" >&2`,
    "exit 1",
  ],
  "; ",
);

/**
 * Uses the GitHub App token from the credential broker for GitHub calls when one is set.
 * @hime5 msch.repository-tasks.broker-token
 */
const BROKER_TOKEN = `GH_TOKEN="\${GITHUB_APP_TOKEN:-$GH_TOKEN}"`;

/**
 * Folder where the daily agent check keeps its state between runs.
 * @hime5 msch.repository-tasks.agent-state
 */
const AGENT_STATE = `"\${RUNNER_TEMP:-\${TMPDIR:-/tmp}}/msch-agents"`;

/**
 * Daily maintenance run: exits, landed releases, upstream and reference checks and agent state,
 * failing when references are out of date.
 * @hime5 msch.repository-tasks.daily-command
 */
const DAILY = `msch exits; msch published --landed; ${BROKER_TOKEN} msch upstream; ${BROKER_TOKEN} msch refs; refs=$?; msch agents ${AGENT_STATE} && exit "$refs"`;

/**
 * Runs the tests of changed workspaces, passing when there are none.
 * @hime5 msch.repository-tasks.test-command
 */
const TEST = "msch changed -- vp test run --passWithNoTests";

/**
 * Checks Rust formatting and runs clippy with warnings denied.
 * @hime5 msch.repository-tasks.cargo-command
 */
const CARGO =
  "cargo fmt --all --check && cargo clippy --workspace --all-targets --locked -- -D warnings";

/** Adds the Rust check task when the repository has Rust inputs. */
const cargoTasks = (cargo: Option.Option<CargoInputs>): Tasks =>
  Option.match(cargo, {
    onNone: (): Tasks => ({}),
    onSome: (inputs): Tasks => ({
      cargo: {
        command: CARGO,
        cache: { input: [...inputs], output: [], untrackedEnv: UNTRACKED_ENV },
      },
    }),
  });

/**
 * Commands the verify task runs, by task name.
 * @hime5 msch.repository-tasks.verify-commands
 */
export const MSCH_VERIFY_COMMANDS = {
  check: CHECK,
  msch: MSCH,
  audit: AUDIT,
  published: "msch published",
  compat: COMPAT,
  y8: Y8,
  wism: WISM,
  fu4: FU4,
} as const;

/**
 * Every command a repository root task runs, the verify ones plus the tests.
 * @hime5 msch.repository-tasks.task-commands
 */
export const MSCH_TASK_COMMANDS = { ...MSCH_VERIFY_COMMANDS, test: TEST } as const;

/**
 * Tasks the ci task depends on besides workspace tests.
 * @hime5 msch.repository-tasks.ci-tasks
 */
export const CI_TASKS = [TASK_NAMES.verify, TASK_NAMES.test] as const;

/**
 * Name of the task that reports how long the metered checks ran.
 * @hime5 msch.repository-tasks.usage-task
 */
const USAGE_TASK = "usage";

/**
 * Checks whose runtime is recorded for the usage report.
 * @hime5 msch.repository-tasks.metered-tasks
 */
const METERED_TASKS = ["check", "msch", "y8", "wism", "fu4"] as const;

/** Runs a command with the usage meter writing to the repository's spool. */
export const meteredCommand = (command: string): string =>
  `USAGE_METER_SPOOL="$PWD/${USAGE_SPOOL}" ${command}`;

/** Command that sends the metered runtimes to the given endpoint. */
const usageCommandOf = ({ endpoint }: UsageOptions): string => `msch usage --endpoint ${endpoint}`;

/** Wraps a command with the usage meter when metering is configured. */
const commandOf =
  (usage: Option.Option<UsageOptions>) =>
  (command: string): string =>
    Option.match(usage, { onNone: () => command, onSome: () => meteredCommand(command) });

/** Adds the usage report task after the metered checks when metering is configured. */
const usageTasks = (usage: Option.Option<UsageOptions>): Tasks =>
  Option.match(usage, {
    onNone: (): Tasks => ({}),
    onSome: (options): Tasks => ({
      [USAGE_TASK]: {
        command: usageCommandOf(options),
        dependsOn: [...METERED_TASKS],
        cache: false,
      },
    }),
  });

/**
 * Root tasks of a repository: the checks, tests, daily run, verify and ci, with their dependencies
 * and cache settings.
 */
export const tasksOf = ({
  workspace,
  commands,
  usage,
  cargo,
}: TaskOptions): NonNullable<NonNullable<UserConfig["run"]>["tasks"]> => {
  const inputs = [{ auto: true }, ...workspace.ignoredDirectories, ...NOT_INPUTS];
  const run = commandOf(usage);
  const checks: Tasks = {
    ...commands,
    check: {
      command: run(CHECK),
      cache: { input: inputs, untrackedEnv: UNTRACKED_ENV },
    },
    msch: {
      command: run(MSCH_VERIFY_COMMANDS.msch),
      dependsOn: ["check", ...workspace.tasks.native],
      cache: false,
    },
    audit: { command: AUDIT, cache: false },
    y8: { command: run(Y8), dependsOn: [...workspace.tasks.native], cache: false },
    wism: { command: run(WISM), dependsOn: [...workspace.tasks.native], cache: false },
    fu4: { command: run(FU4), dependsOn: [...workspace.tasks.native], cache: false },
    published: { command: MSCH_TASK_COMMANDS.published, cache: false },
    compat: { command: COMPAT, dependsOn: ["msch"], cache: false },
    ...cargoTasks(cargo),
    ...usageTasks(usage),
  };
  return {
    ...checks,
    test: {
      command: TEST,
      dependsOn: ["check", ...workspace.tasks.native],
      cache: { input: [...inputs, "!**/.cache/**"] },
    },
    daily: { command: DAILY, dependsOn: [...workspace.tasks.native], cache: false },
    verify: { command: [], dependsOn: [...workspace.tasks.verify, ...Rec.keys(checks)] },
    ci: { command: [], dependsOn: [...CI_TASKS, ...workspace.tasks.test] },
  };
};

/**
 * Reinstalls dependencies after git changes the checkout, so installed packages follow the
 * lockfile.
 * @hime5 msch.repository-tasks.reinstall
 */
const REINSTALL = "vp install";

/**
 * Git hooks every repository gets: staged checks, commit message check, verify before push and
 * reinstall after checkout changes.
 * @hime5 msch.repository-tasks.git-hooks
 */
export const GIT_HOOKS = {
  "pre-commit": ["vp staged", "vp exec msch --staged"],
  "commit-msg": ['vp exec msch --commit-msg "$1"'],
  "pre-push": ["vp exec msch --pre-push", "vp run verify"],
  "post-checkout": [`[ "$3" = 0 ] || ${REINSTALL}`],
  "post-merge": [REINSTALL],
  "post-rewrite": [REINSTALL],
} as const satisfies GitHooksSection;

/** Default git hooks with the repository's own hooks taking precedence. */
export const gitHooksOf = (hooks: GitHooksSection = {}): GitHooksSection => ({
  ...GIT_HOOKS,
  ...hooks,
});

/** Binary tools installed from GitHub releases, by repository. */
export type ToolsSection = NonNullable<ToolSections["tools"]>;

/** Default release tools, the OpenTelemetry collector and Weaver, plus the repository's own. */
export const toolsOf = (tools: ToolsSection = {}): ToolsSection => ({
  "open-telemetry/opentelemetry-collector-releases": { version: "0.166.0", bin: ["otelcol"] },
  "open-telemetry/weaver": { version: "0.28.0" },
  ...tools,
});
