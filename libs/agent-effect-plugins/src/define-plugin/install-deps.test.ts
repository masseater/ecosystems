import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import {
  Array as Arr,
  Config,
  Effect,
  FileSystem,
  Path,
  Stream,
  String as Str,
  pipe,
} from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { INSTALL_DEPS_FILE, installDepsScript } from "./install-deps.ts";

/** @hime5 agent-effect-plugins.test.install-deps.workspace */
const WORKSPACE = "registry: https://registry.example/\n";

/** @hime5 agent-effect-plugins.test.install-deps.package-json */
const PACKAGE_JSON = '{ "name": "guard", "private": true }\n';

/** @hime5 agent-effect-plugins.test.install-deps.patch */
const PATCH = "--- a/index.js\n+++ b/index.js\n";

/** @hime5 agent-effect-plugins.test.install-deps.fake-pnpm */
const FAKE_PNPM = `#!/bin/sh
printf '%s\\n' "$*" >> "$PNPM_CALLS"
if [ -n "\${PNPM_FAILURE:-}" ]; then
  echo "$PNPM_FAILURE" >&2
  exit 1
fi
mkdir -p "$5/node_modules"
`;

/** @hime5 agent-effect-plugins.test.install-deps.executable */
const EXECUTABLE = 0o755;

/** @hime5 agent-effect-plugins.test.install-deps.success */
const SUCCESS = 0;

/** @hime5 agent-effect-plugins.test.install-deps.installs-for-three-runs */
const INSTALLS_FOR_THREE_RUNS = 2;

/** @hime5 agent-effect-plugins.test.install-deps.places */
type Places = Readonly<{ plugin: string; data: string; calls: string; bin: string }>;

const sandbox = Effect.fn(function* sandbox() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped({ prefix: "install-deps-" });
  const places: Places = {
    plugin: path.join(root, "plugin"),
    data: path.join(root, "data"),
    calls: path.join(root, "pnpm-calls.txt"),
    bin: path.join(root, "bin"),
  };
  yield* fs.makeDirectory(path.join(places.plugin, "hooks/patches"), { recursive: true });
  yield* fs.makeDirectory(places.bin, { recursive: true });
  yield* fs.writeFileString(path.join(places.bin, "pnpm"), FAKE_PNPM);
  yield* fs.chmod(path.join(places.bin, "pnpm"), EXECUTABLE);
  return places;
});

const writePlugin = Effect.fn(function* writePlugin(places: Places, patch: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.writeFileString(path.join(places.plugin, "package.json"), PACKAGE_JSON);
  yield* fs.writeFileString(
    path.join(places.plugin, INSTALL_DEPS_FILE),
    installDepsScript(WORKSPACE),
  );
  yield* fs.writeFileString(path.join(places.plugin, "hooks/patches/effect.patch"), patch);
});

const runInstaller = Effect.fn(function* runInstaller(
  places: Places,
  env: Readonly<Record<string, string>> = {},
  words: readonly string[] = [],
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const searchPath = yield* Config.String("PATH");
  const handle = yield* spawner.spawn(
    ChildProcess.make("sh", [INSTALL_DEPS_FILE, ...words], {
      cwd: places.plugin,
      extendEnv: true,
      env: {
        CLAUDE_PLUGIN_ROOT: places.plugin,
        CLAUDE_PLUGIN_DATA: places.data,
        PNPM_CALLS: places.calls,
        PATH: `${places.bin}:${searchPath}`,
        ...env,
      },
    }),
  );
  const output = yield* handle.stdout.pipe(Stream.decodeText(), Stream.mkString);
  const code = yield* handle.exitCode;
  return { code, output };
});

const callsOf = Effect.fn(function* callsOf(places: Places) {
  const fs = yield* FileSystem.FileSystem;
  const text = yield* fs.readFileString(places.calls).pipe(Effect.orElseSucceed(() => ""));
  return pipe(text, Str.trimEnd, Str.split("\n"), Arr.filter(Str.isNonEmpty));
});

const packagesOf = Effect.fn(function* packagesOf(places: Places) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const linked = yield* fs.readLink(path.join(places.plugin, "node_modules"));
  return path.dirname(linked);
});

const installedOf = Effect.fn(function* installedOf(places: Places) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const packages = yield* packagesOf(places);
  return yield* Effect.all(
    {
      sets: fs.readDirectory(path.join(places.data, "packages")),
      workspace: fs.readFileString(path.join(packages, "pnpm-workspace.yaml")),
      patch: fs.readFileString(path.join(packages, "patches/effect.patch")),
      set: Effect.succeed(path.basename(packages)),
    },
    { concurrency: 1 },
  );
});

/** @hime5 agent-effect-plugins.test.install-deps.installs-into-the-data-directory */
const installsIntoTheDataDirectory = Effect.gen(function* installsIntoTheDataDirectory() {
  const places = yield* sandbox();
  yield* writePlugin(places, PATCH);
  const ran = yield* runInstaller(places);
  const { sets, set, workspace, patch } = yield* installedOf(places);
  const calls = yield* callsOf(places);

  expect(ran).toStrictEqual({ code: SUCCESS, output: "" });
  expect({ sets, workspace, patch }).toStrictEqual({
    sets: [set],
    workspace: WORKSPACE,
    patch: PATCH,
  });
  expect(calls).toStrictEqual([
    expect.stringContaining(
      `install --prod --no-frozen-lockfile --dir ${places.data}/packages/.staging-`,
    ),
  ]);
});

/** @hime5 agent-effect-plugins.test.install-deps.installs-again-when-a-patch-changes */
const installsAgainWhenAPatchChanges = Effect.gen(function* installsAgainWhenAPatchChanges() {
  const places = yield* sandbox();
  yield* writePlugin(places, PATCH);
  yield* runInstaller(places);
  yield* writePlugin(places, PATCH);
  yield* runInstaller(places);
  yield* writePlugin(places, `${PATCH}+changed\n`);
  yield* runInstaller(places);
  const calls = yield* callsOf(places);

  expect(calls).toHaveLength(INSTALLS_FOR_THREE_RUNS);
});

/** @hime5 agent-effect-plugins.test.install-deps.failure */
const FAILURE = { PNPM_FAILURE: "ERR_PNPM_FETCH_403" };

const skippedRun = Effect.fn(function* skippedRun(env: Readonly<Record<string, string>>) {
  const places = yield* sandbox();
  yield* writePlugin(places, PATCH);
  return yield* runInstaller(places, { PLUGIN_ROOT: places.plugin, ...env });
});

/** @hime5 agent-effect-plugins.test.install-deps.tells-claude-why-hooks-were-skipped */
const tellsClaudeWhyHooksWereSkipped = Effect.gen(function* tellsClaudeWhyHooksWereSkipped() {
  const failed = yield* skippedRun(FAILURE);
  const homeless = yield* skippedRun({ CLAUDE_PLUGIN_DATA: "" });

  expect(failed.code).toBe(SUCCESS);
  expect(failed.output).toContain(FAILURE.PNPM_FAILURE);
  expect(homeless.code).toBe(SUCCESS);
  expect(homeless.output).toContain("no directory");
});

/** @hime5 agent-effect-plugins.test.install-deps.prints-nothing-for-antigravity */
const printsNothingForAntigravity = Effect.gen(function* printsNothingForAntigravity() {
  const ran = yield* skippedRun({ ...FAILURE, CLAUDE_PLUGIN_ROOT: "" });

  expect(ran).toStrictEqual({ code: SUCCESS, output: "" });
});

/** @hime5 agent-effect-plugins.test.install-deps.failed */
const FAILED = 1;

/** @hime5 agent-effect-plugins.test.install-deps.fails-when-the-hook-must-run */
const failsWhenTheHookMustRun = Effect.gen(function* failsWhenTheHookMustRun() {
  const places = yield* sandbox();
  yield* writePlugin(places, PATCH);
  const ran = yield* runInstaller(places, FAILURE, ["guard.ts", "--must-run"]);

  expect(ran).toStrictEqual({ code: FAILED, output: "" });
});

/** @hime5 agent-effect-plugins.test.install-deps.print-flags */
const PRINT_FLAGS = "console.log(process.execArgv.join(' '));\n";

const slowSandbox = Effect.fn(function* slowSandbox() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const places = yield* sandbox();
  yield* writePlugin(places, PATCH);
  yield* fs.writeFileString(path.join(places.plugin, "hooks/flags.js"), PRINT_FLAGS);
  yield* fs.writeFileString(path.join(places.bin, "pnpm"), `${FAKE_PNPM}sleep 2\n`);
  return places;
});

/** @hime5 agent-effect-plugins.test.install-deps.passes-the-time-left */
const passesTheTimeLeft = Effect.gen(function* passesTheTimeLeft() {
  const places = yield* slowSandbox();
  const words = ["flags.js", "--must-run", "--no-warnings", "--within=60000"];
  const first = yield* runInstaller(places, {}, words);
  const next = yield* runInstaller(places, {}, words);

  expect(first.output).toMatch(/^--no-warnings --process-timeout=5[678]000ms\n$/u);
  expect(next.output).toBe("--no-warnings --process-timeout=60000ms\n");
});

const lockedBy = Effect.fn(function* lockedBy(places: Places, holder: number) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* writePlugin(places, PATCH);
  yield* runInstaller(places);
  const packages = yield* packagesOf(places);
  yield* fs.remove(packages, { recursive: true });
  yield* fs.makeDirectory(`${packages}.lock`);
  yield* fs.writeFileString(path.join(`${packages}.lock`, "pid"), `${holder}\n`);
});

/** @hime5 agent-effect-plugins.test.install-deps.tells-that-another-install-is-running */
const tellsThatAnotherInstallIsRunning = Effect.gen(function* tellsThatAnotherInstallIsRunning() {
  const places = yield* sandbox();
  yield* lockedBy(places, process.pid);
  const waited = yield* runInstaller(places, { HOOK_DEPS_WAIT_SECONDS: "0" });

  expect(waited.code).toBe(SUCCESS);
  expect(waited.output).toContain("still installing");
});

/** @hime5 agent-effect-plugins.test.install-deps.takes-over-from-a-stopped-process */
const takesOverFromAStoppedProcess = Effect.gen(function* takesOverFromAStoppedProcess() {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const stopped = yield* spawner.spawn(ChildProcess.make("true", []));
  yield* stopped.exitCode;
  const places = yield* sandbox();
  yield* lockedBy(places, stopped.pid);
  const ran = yield* runInstaller(places, { HOOK_DEPS_WAIT_SECONDS: "0" });

  expect(ran).toStrictEqual({ code: SUCCESS, output: "" });
});

/** @hime5 agent-effect-plugins.test.install-deps.installs-after-a-failure */
const INSTALLS_AFTER_A_FAILURE = 1;

/** @hime5 agent-effect-plugins.test.install-deps.waits-after-a-failure */
const waitsAfterAFailure = Effect.gen(function* waitsAfterAFailure() {
  const places = yield* sandbox();
  yield* writePlugin(places, PATCH);
  yield* runInstaller(places, FAILURE);
  const next = yield* runInstaller(places);
  const calls = yield* callsOf(places);

  expect(calls).toHaveLength(INSTALLS_AFTER_A_FAILURE);
  expect(next.output).toContain(FAILURE.PNPM_FAILURE);
});

const installsBoth = Effect.fn(function* installsBoth() {
  const older = yield* sandbox();
  const another = yield* sandbox();
  const newer = { ...another, data: older.data };
  yield* writePlugin(older, PATCH);
  yield* writePlugin(newer, `${PATCH}+changed\n`);
  yield* runInstaller(older);
  yield* runInstaller(newer);
  return { older: yield* packagesOf(older), newer: yield* packagesOf(newer) };
});

/** @hime5 agent-effect-plugins.test.install-deps.keeps-the-packages-of-each-version */
const keepsThePackagesOfEachVersion = Effect.gen(function* keepsThePackagesOfEachVersion() {
  const fs = yield* FileSystem.FileSystem;
  const packages = yield* installsBoth();
  const kept = yield* fs.exists(`${packages.older}/node_modules`);

  expect(packages.older).not.toBe(packages.newer);
  expect(kept).toBe(true);
});

layer(nodeServices)("install-deps.sh", (it) => {
  it.effect(
    "installs with pnpm into the data directory, with the workspace settings and patches",
    () => Effect.scoped(installsIntoTheDataDirectory),
  );

  it.effect("installs again only when the package, installer or a patch changes", () =>
    Effect.scoped(installsAgainWhenAPatchChanges),
  );

  it.effect("tells Claude why the hooks were skipped", () =>
    Effect.scoped(tellsClaudeWhyHooksWereSkipped),
  );

  it.effect("tells Claude that another process is still installing", () =>
    Effect.scoped(tellsThatAnotherInstallIsRunning),
  );

  it.effect("takes over from a process that stopped while it was installing", () =>
    Effect.scoped(takesOverFromAStoppedProcess),
  );

  it.effect("does not try again right after a failure", () => Effect.scoped(waitsAfterAFailure));

  it.effect("keeps the packages of each version of the plugin", () =>
    Effect.scoped(keepsThePackagesOfEachVersion),
  );

  it.effect("fails instead when the hook must run", () => Effect.scoped(failsWhenTheHookMustRun));

  it.effect("takes the time of the installation from the hook's own limit", () =>
    Effect.scoped(passesTheTimeLeft),
  );

  it.effect("prints nothing for Antigravity when the hooks are skipped", () =>
    Effect.scoped(printsNothingForAntigravity),
  );
});
