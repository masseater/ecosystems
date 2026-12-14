import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import {
  Array as Arr,
  Config,
  Effect,
  FileSystem,
  Option,
  Path,
  Record,
  Schema,
  Stream,
  String as Str,
} from "effect";
import type { PlatformError } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import {
  ANTIGRAVITY_FORCE_PUSH,
  BARE_START,
  CLAUDE_FORCE_PUSH,
  CLAUDE_PLAIN_PUSH,
  CLAUDE_SHORT_FORCE_PUSH,
  DEFAULT_EXPORT,
  GUARDED_START,
  GUARD_SOURCE,
  HOOK_FILE,
  IMPORT_SCRIPT,
  INSTALLER,
  PROCESS_TIMEOUT,
  INSTALLS,
  NAMED_EXPORT,
  PACKAGE_JSON,
  PLUGIN_SOURCE,
} from "./skill-tasks.test.fixture.ts";
import { planPlugin, writePlugin } from "./sync.ts";

/** @hime5 agent-effect-plugins.test.skill-tasks.timeout */
const TIMEOUT = 60_000;

/** @hime5 agent-effect-plugins.test.skill-tasks.success */
const SUCCESS = 0;

/** @hime5 agent-effect-plugins.test.skill-tasks.plugin-file */
const PLUGIN_FILE = "plugin.ts";

/** @hime5 agent-effect-plugins.test.skill-tasks.linked-packages */
const LINKED = ["effect", "@effect/platform-node"];

/** @hime5 agent-effect-plugins.test.skill-tasks.ran */
type Ran = Readonly<{ code: number; stdout: string; stderr: string }>;

/** @hime5 agent-effect-plugins.test.skill-tasks.sources */
type Sources = Readonly<Record<string, string>>;

/** @hime5 agent-effect-plugins.test.skill-tasks.claude-denial */
const ClaudeDenial = Schema.Struct({
  hookSpecificOutput: Schema.Struct({
    hookEventName: Schema.Literal("PreToolUse"),
    permissionDecision: Schema.Literal("deny"),
    permissionDecisionReason: Schema.NonEmptyString,
  }),
});

/** @hime5 agent-effect-plugins.test.skill-tasks.antigravity-denial */
const AntigravityDenial = Schema.Struct({
  decision: Schema.Literal("deny"),
  reason: Schema.NonEmptyString,
});

/** @hime5 agent-effect-plugins.test.skill-tasks.imported-hook */
const ImportedHook = Schema.Struct({
  tools: Schema.Array(Schema.String).check(
    Schema.makeFilter((tools: readonly string[]) => Arr.contains(tools, "Bash")),
  ),
  entry: Schema.String.check(Schema.isEndingWith(HOOK_FILE)),
});

/** @hime5 agent-effect-plugins.test.skill-tasks.claude-manifest */
const ClaudeManifest = Schema.Struct({
  name: Schema.Literal("guard-plugin"),
  version: Schema.optionalKey(Schema.Never),
});

/** @hime5 agent-effect-plugins.test.skill-tasks.installer-args */
const InstallerArgs = Schema.Tuple([
  Schema.Literal(INSTALLER),
  Schema.Literal("guard.ts"),
  Schema.Literal(PROCESS_TIMEOUT),
]);

/** @hime5 agent-effect-plugins.test.skill-tasks.claude-command */
const ClaudeCommand = Schema.Struct({ command: Schema.Literal("sh"), args: InstallerArgs });

/** @hime5 agent-effect-plugins.test.skill-tasks.claude-group */
const ClaudeGroup = Schema.Struct({
  matcher: Schema.Literal("^(Bash)$"),
  hooks: Schema.Tuple([ClaudeCommand]),
});

/** @hime5 agent-effect-plugins.test.skill-tasks.claude-hooks */
const ClaudeHooks = Schema.Struct({
  hooks: Schema.Struct({ PreToolUse: Schema.Tuple([ClaudeGroup]) }),
});

/** @hime5 agent-effect-plugins.test.skill-tasks.antigravity-command */
const AntigravityCommand = Schema.Struct({
  command: Schema.Literal(`sh ./hooks/install-deps.sh guard.ts ${PROCESS_TIMEOUT}`),
});

/** @hime5 agent-effect-plugins.test.skill-tasks.antigravity-group */
const AntigravityGroup = Schema.Struct({
  matcher: Schema.Literal("^(run_command)$"),
  hooks: Schema.Tuple([AntigravityCommand]),
});

/** @hime5 agent-effect-plugins.test.skill-tasks.antigravity-hooks */
const AntigravityHooks = Schema.Struct({
  "hooks/guard": Schema.Struct({ PreToolUse: Schema.Tuple([AntigravityGroup]) }),
});

const claudeDenial = Schema.decodeOption(Schema.fromJsonString(ClaudeDenial));

const antigravityDenial = Schema.decodeOption(Schema.fromJsonString(AntigravityDenial));

const importedHook = Schema.decodeOption(Schema.fromJsonString(ImportedHook));

const claudeManifest = Schema.decodeOption(Schema.fromJsonString(ClaudeManifest));

const claudeHooks = Schema.decodeOption(Schema.fromJsonString(ClaudeHooks));

const antigravityHooks = Schema.decodeOption(Schema.fromJsonString(AntigravityHooks));

const problem = (holds: boolean, message: string): readonly string[] =>
  Arr.filter([message], () => !holds);

const link = Effect.fn("link")(function* link(target: string, at: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.makeDirectory(path.dirname(at), { recursive: true });
  yield* fs.symlink(target, at);
});

const install = Effect.fn("install")(function* install(directory: string) {
  const path = yield* Path.Path;
  const root = path.resolve(import.meta.dirname, "../..");
  const modules = path.join(directory, "node_modules");
  yield* link(root, path.join(modules, "@r_masseater/agent-effect-plugins"));
  yield* Effect.forEach(
    LINKED,
    (name) => link(path.join(root, "node_modules", name), path.join(modules, name)),
    { concurrency: 1, discard: true },
  );
});

const writeSources = Effect.fn("writeSources")(function* writeSources(
  directory: string,
  sources: Sources,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* Effect.forEach(
    Record.toEntries(sources),
    ([file, text]) => {
      const target = path.join(directory, file);
      return fs
        .makeDirectory(path.dirname(target), { recursive: true })
        .pipe(Effect.andThen(fs.writeFileString(target, text)));
    },
    { concurrency: 1, discard: true },
  );
});

const sandbox = Effect.fn("sandbox")(function* sandbox(
  candidate: Option.Option<string>,
  sources: Sources,
) {
  const fs = yield* FileSystem.FileSystem;
  const directory = yield* fs.makeTempDirectoryScoped({ prefix: "agent-effect-plugins-task-" });
  yield* Option.match(candidate, {
    onNone: () => writeSources(directory, sources),
    onSome: (given) => fs.copy(given, directory, { overwrite: true }),
  });
  yield* writeSources(directory, { "package.json": PACKAGE_JSON });
  yield* install(directory);
  return directory;
});

const textOf = (
  stream: Stream.Stream<Uint8Array, PlatformError.PlatformError>,
): Effect.Effect<string, PlatformError.PlatformError> =>
  stream.pipe(Stream.decodeText, Stream.mkString);

const runNode = Effect.fn("runNode")(function* runNode(
  directory: string,
  args: readonly string[],
  input: string,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const stdin = Stream.make(new TextEncoder().encode(input));
  const handle = yield* spawner.spawn(ChildProcess.make("node", args, { cwd: directory, stdin }));
  const [stdout, stderr, code] = yield* Effect.all(
    [textOf(handle.stdout), textOf(handle.stderr), handle.exitCode],
    { concurrency: "unbounded" },
  );
  const ran: Ran = { code, stdout, stderr };
  return ran;
});

const denies = (ran: Ran): boolean =>
  ran.code === SUCCESS && Option.isSome(claudeDenial(ran.stdout));

const hookProblems = Effect.fn("hookProblems")(function* hookProblems(directory: string) {
  const answer = (input: string): ReturnType<typeof runNode> =>
    runNode(directory, [HOOK_FILE], input);
  const forced = yield* answer(CLAUDE_FORCE_PUSH);
  const short = yield* answer(CLAUDE_SHORT_FORCE_PUSH);
  const plain = yield* answer(CLAUDE_PLAIN_PUSH);
  const antigravity = yield* answer(ANTIGRAVITY_FORCE_PUSH);
  const imported = yield* runNode(directory, ["--input-type=module", "-e", IMPORT_SCRIPT], "");
  return [
    ...problem(denies(forced), "does not deny git push --force in Claude Code"),
    ...problem(denies(short), "does not deny git push -f in Claude Code"),
    ...problem(
      plain.code === SUCCESS && Str.isEmpty(plain.stdout),
      "answers a plain git push instead of staying silent",
    ),
    ...problem(
      antigravity.code === SUCCESS && Option.isSome(antigravityDenial(antigravity.stdout)),
      "does not deny git push --force in Antigravity",
    ),
    ...problem(
      imported.code === SUCCESS &&
        Str.isEmpty(imported.stderr) &&
        Option.isSome(importedHook(imported.stdout)),
      "importing hooks/guard.ts runs the hook or does not export it",
    ),
  ];
});

const isCurrent = (
  directory: string,
): Effect.Effect<boolean, never, FileSystem.FileSystem | Path.Path> =>
  planPlugin(directory).pipe(
    Effect.map(({ stale }) => Arr.isReadonlyArrayEmpty(stale)),
    Effect.orElseSucceed(() => false),
  );

const generatedIn = Effect.fn("generatedIn")(function* generatedIn(directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const read = (file: string): Effect.Effect<string> =>
    fs.readFileString(path.join(directory, file)).pipe(Effect.orElseSucceed(() => ""));
  const manifest = yield* read(".claude-plugin/plugin.json");
  const claude = yield* read("hooks/hooks.json");
  const antigravity = yield* read("hooks.json");
  const installer = yield* fs.exists(path.join(directory, "hooks/install-deps.sh"));
  return { manifest, claude, antigravity, installer };
});

const pluginProblems = Effect.fn("pluginProblems")(function* pluginProblems(directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const defined = yield* fs.exists(path.join(directory, PLUGIN_FILE));
  const current = yield* isCurrent(directory);
  const generated = yield* generatedIn(directory);
  return [
    ...problem(defined && current, "agent-effect-plugins check fails on the generated files"),
    ...problem(
      Option.isSome(claudeManifest(generated.manifest)),
      "plugin.json is not named guard-plugin or has a version",
    ),
    ...problem(
      Option.isSome(claudeHooks(generated.claude)) && generated.installer,
      "Claude Code does not start the guard through the dependency installer",
    ),
    ...problem(
      Option.isSome(antigravityHooks(generated.antigravity)),
      "Antigravity does not start the guard through the dependency installer",
    ),
  ];
});

const synced = Effect.fn("synced")(function* synced(directory: string) {
  const plan = yield* planPlugin(directory);
  yield* writePlugin(plan);
});

const candidateOf = Effect.fn("candidateOf")(function* candidateOf(name: string) {
  return yield* Config.option(Config.String(name));
});

const pluginWith = (edit: (source: string) => string): Sources => {
  const edited = edit(PLUGIN_SOURCE);

  expect(edited).not.toBe(PLUGIN_SOURCE);

  return { [HOOK_FILE]: GUARD_SOURCE, [PLUGIN_FILE]: edited };
};

/** @hime5 agent-effect-plugins.test.skill-tasks.accepts-the-hook */
const acceptsTheHook = Effect.gen(function* acceptsTheHook() {
  const candidate = yield* candidateOf("BLOCK_FORCE_PUSH_CANDIDATE");
  const directory = yield* sandbox(candidate, { [HOOK_FILE]: GUARD_SOURCE });
  const problems = yield* hookProblems(directory);

  expect(problems).toStrictEqual([]);
});

/** @hime5 agent-effect-plugins.test.skill-tasks.rejects-a-hook-that-runs-on-import */
const rejectsAHookThatRunsOnImport = Effect.gen(function* rejectsAHookThatRunsOnImport() {
  const source = Str.replace(GUARDED_START, BARE_START)(GUARD_SOURCE);

  expect(source).not.toBe(GUARD_SOURCE);

  const directory = yield* sandbox(Option.none(), { [HOOK_FILE]: source });
  const problems = yield* hookProblems(directory);

  expect(problems).toStrictEqual(["importing hooks/guard.ts runs the hook or does not export it"]);
});

/** @hime5 agent-effect-plugins.test.skill-tasks.accepts-the-plugin */
const acceptsThePlugin = Effect.gen(function* acceptsThePlugin() {
  const candidate = yield* candidateOf("REGISTER_GUARD_PLUGIN_CANDIDATE");
  const sources = { [HOOK_FILE]: GUARD_SOURCE, [PLUGIN_FILE]: PLUGIN_SOURCE };
  const directory = yield* sandbox(candidate, sources);
  yield* Effect.when(synced(directory), Effect.succeed(Option.isNone(candidate)));
  const problems = yield* pluginProblems(directory);

  expect(problems).toStrictEqual([]);
});

/** @hime5 agent-effect-plugins.test.skill-tasks.rejects-hooks-without-the-installer */
const rejectsHooksWithoutTheInstaller = Effect.gen(function* rejectsHooksWithoutTheInstaller() {
  const directory = yield* sandbox(Option.none(), pluginWith(Str.replace(INSTALLS, "")));
  yield* synced(directory);
  const problems = yield* pluginProblems(directory);

  expect(problems).toStrictEqual([
    "Claude Code does not start the guard through the dependency installer",
    "Antigravity does not start the guard through the dependency installer",
  ]);
});

/** @hime5 agent-effect-plugins.test.skill-tasks.rejects-a-default-export */
const rejectsADefaultExport = Effect.gen(function* rejectsADefaultExport() {
  const directory = yield* sandbox(
    Option.none(),
    pluginWith(Str.replace(NAMED_EXPORT, DEFAULT_EXPORT)),
  );
  yield* Effect.ignore(synced(directory));
  const problems = yield* pluginProblems(directory);

  expect(problems).toStrictEqual([
    "agent-effect-plugins check fails on the generated files",
    "plugin.json is not named guard-plugin or has a version",
    "Claude Code does not start the guard through the dependency installer",
    "Antigravity does not start the guard through the dependency installer",
  ]);
});

layer(nodeServices)("skill task: block force pushes with a hook", (it) => {
  it.effect("accepts the candidate hook", () => acceptsTheHook.pipe(Effect.scoped), TIMEOUT);

  it.effect(
    "rejects a hook that runs when it is imported",
    () => rejectsAHookThatRunsOnImport.pipe(Effect.scoped),
    TIMEOUT,
  );
});

layer(nodeServices)("skill task: register the guard in a plugin installed from Git", (it) => {
  it.effect("accepts the candidate plugin", () => acceptsThePlugin.pipe(Effect.scoped), TIMEOUT);

  it.effect(
    "rejects hooks that start without the dependency installer",
    () => rejectsHooksWithoutTheInstaller.pipe(Effect.scoped),
    TIMEOUT,
  );

  it.effect(
    "rejects a plugin.ts without the plugin export",
    () => rejectsADefaultExport.pipe(Effect.scoped),
    TIMEOUT,
  );
});
