import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Path,
  Record as Rec,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import { recommended } from "#/presets/index.ts";

import { CACHE_DIRECTORY } from "./cache.ts";
import { cliFor, withOnline } from "./cli.ts";
import { definePlugin, defineRule, lint, lintText } from "./index.ts";
import type { Diagnostic, Fu4Config, Plugin, RuleContext } from "./index.ts";

/** @hime5 fu4.test.cache.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 fu4.test.cache.workflow-path */
const WORKFLOW_PATH = ".github/workflows/ci.yml";

/** @hime5 fu4.test.cache.secondary-workflow-path */
const SECONDARY_WORKFLOW_PATH = ".github/workflows/release.yml";

/** @hime5 fu4.test.cache.local-action-path */
const LOCAL_ACTION_PATH = ".github/actions/local/action.yml";

/** @hime5 fu4.test.cache.workflow-body */
const WORKFLOW_BODY = "name: ci\non: push\njobs:\n  build:\n    runs-on: ubuntu-latest\n";

/** @hime5 fu4.test.cache.updated-workflow-body */
const UPDATED_WORKFLOW_BODY =
  "name: ci-updated\non: push\njobs:\n  build:\n    runs-on: ubuntu-latest\n";

/** @hime5 fu4.test.cache.recommended-workflow-body */
const RECOMMENDED_WORKFLOW_BODY = [
  "name: ci",
  "on: push",
  "permissions: {}",
  "jobs:",
  "  test:",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - uses: ./.github/actions/local",
  "        with:",
  "          greeting: hello",
  "",
].join("\n");

/** @hime5 fu4.test.cache.local-action-with-input */
const LOCAL_ACTION_WITH_INPUT = [
  "name: local",
  "description: Local composite action",
  "inputs:",
  "  greeting:",
  "    description: Greeting text",
  "    required: true",
  "runs:",
  "  using: composite",
  "  steps:",
  "    - run: echo hi",
  "      shell: bash",
  "",
].join("\n");

/** @hime5 fu4.test.cache.local-action-without-input */
const LOCAL_ACTION_WITHOUT_INPUT = [
  "name: local",
  "description: Local composite action",
  "runs:",
  "  using: composite",
  "  steps:",
  "    - run: echo hi",
  "      shell: bash",
  "",
].join("\n");

/** @hime5 fu4.test.cache.report-line */
const REPORT_LINE = 1;

/** @hime5 fu4.test.cache.report-column */
const REPORT_COLUMN = 1;

/** @hime5 fu4.test.cache.unseen-evaluations */
const UNSEEN_EVALUATIONS = 0;

/** @hime5 fu4.test.cache.initial-evaluations */
const INITIAL_EVALUATIONS = 1;

/** @hime5 fu4.test.cache.recomputed-evaluations */
const RECOMPUTED_EVALUATIONS = 2;

/** @hime5 fu4.test.cache.subsequent-evaluations */
const SUBSEQUENT_EVALUATIONS = 3;

/** @hime5 fu4.test.cache.probe-counts */
interface ProbeState {
  readonly plugin: Plugin;
  readonly countOf: (file: string) => number;
}

const builtLabel = (present: boolean): string => {
  if (present) {
    return "built";
  }
  return "unbuilt";
};

const workflowProbeMessage = (context: RuleContext): string => {
  const tag = pipe(
    Rec.get(context.settings, "tag"),
    Option.map(String),
    Option.getOrElse(() => "unset"),
  );
  const suffix = pipe(
    Rec.get(context.options, "suffix"),
    Option.map(String),
    Option.getOrElse(() => "plain"),
  );
  const headline = pipe(
    Arr.head(context.source.lines),
    Option.getOrElse(() => ""),
  );
  return `${headline}|${tag}|${suffix}`;
};

const localFilesProbeMessage = (context: RuleContext): string => {
  const note = Option.getOrElse(context.project.read("notes.txt"), () => "missing-note");
  const optionalNote = Option.getOrElse(
    context.project.read("optional.txt"),
    () => "missing-optional",
  );
  const actionLine = pipe(
    context.project.parse(LOCAL_ACTION_PATH),
    Option.flatMap((parsed) => Arr.head(parsed.lines)),
    Option.getOrElse(() => "missing-action"),
  );
  const built = builtLabel(context.project.exists("dist/index.js"));
  return `${note}|${optionalNote}|${actionLine}|${built}`;
};

const makeProbe = (): ProbeState => {
  const seen: Record<string, number> = {};
  const increment = (file: string): void => {
    const previous = Option.getOrElse(Rec.get(seen, file), () => UNSEEN_EVALUATIONS);
    seen[file] = previous + INITIAL_EVALUATIONS;
  };
  const plugin = definePlugin({
    rules: {
      "probe-workflow": defineRule({
        meta: { description: "Counts executions and reports workflow name" },
        check: (context) => {
          increment(context.filename);
          context.report({
            message: workflowProbeMessage(context),
            line: REPORT_LINE,
            column: REPORT_COLUMN,
          });
        },
      }),
      "probe-local-files": defineRule({
        meta: { description: "Reads, parses, and probes local project files" },
        check: (context) => {
          increment(context.filename);
          context.report({
            message: localFilesProbeMessage(context),
            line: REPORT_LINE,
            column: REPORT_COLUMN,
          });
        },
      }),
    },
  });
  return {
    plugin,
    countOf: (file) => Option.getOrElse(Rec.get(seen, file), () => UNSEEN_EVALUATIONS),
  };
};

const writeProjectFiles = Effect.fn("writeProjectFiles")(function* writeProjectFiles(
  root: string,
  files: Readonly<Record<string, string>>,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  for (const [relative, body] of Rec.toEntries(files)) {
    const full = path.join(root, relative);
    yield* fileSystem.makeDirectory(path.dirname(full), { recursive: true });
    yield* fileSystem.writeFileString(full, body);
  }
});

const tempProjectWith = Effect.fn("tempProjectWith")(function* tempProjectWith(
  prefix: string,
  files: Readonly<Record<string, string>>,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix });
  yield* writeProjectFiles(root, files);
  return root;
});

const messagesOf = (diagnostics: readonly Diagnostic[]): readonly string[] =>
  pipe(
    diagnostics,
    Arr.map(({ message }) => message),
  );

const hasActionlintAction = (diagnostics: readonly Diagnostic[]): boolean =>
  pipe(
    diagnostics,
    Arr.some(({ rule }) => rule === "actionlint/action"),
  );

const workflowConfigFor = (probe: ProbeState): Fu4Config => ({
  plugins: { probe: probe.plugin },
  rules: { "probe/probe-workflow": "warn" },
  settings: { zizmor: { online: false }, tag: "alpha" },
});

const localFilesConfigFor = (probe: ProbeState): Fu4Config => ({
  plugins: { probe: probe.plugin },
  rules: { "probe/probe-local-files": "error" },
});

const cacheEntriesIn = Effect.fn("cacheEntriesIn")(function* cacheEntriesIn(root: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  return yield* fileSystem.readDirectory(path.join(root, CACHE_DIRECTORY));
});

const hasCacheDir = Effect.fn("hasCacheDir")(function* hasCacheDir(root: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  return yield* fileSystem.exists(path.join(root, CACHE_DIRECTORY));
});

const lintWorkflow = (root: string, config: Fu4Config): ReturnType<typeof lint> =>
  lint({ root, files: [WORKFLOW_PATH], config });

test("skips re-evaluation on a second offline run", () =>
  Effect.gen(function* skipsSecondRun() {
    const root = yield* tempProjectWith("fu4-cache-hit-", { [WORKFLOW_PATH]: WORKFLOW_BODY });
    const probe = makeProbe();
    const config = workflowConfigFor(probe);
    const initial = yield* lintWorkflow(root, config);
    const repeated = yield* lintWorkflow(root, config);
    const cacheEntries = yield* cacheEntriesIn(root);

    expect(Arr.isReadonlyArrayNonEmpty(cacheEntries)).toBe(true);
    expect(repeated).toStrictEqual(initial);
    expect(probe.countOf(WORKFLOW_PATH)).toBe(INITIAL_EVALUATIONS);
  }).pipe(Effect.scoped, services.runPromise));

test("invalidates cached results when workflow contents change", () =>
  Effect.gen(function* invalidatesContent() {
    const root = yield* tempProjectWith("fu4-cache-content-", { [WORKFLOW_PATH]: WORKFLOW_BODY });
    const probe = makeProbe();
    const config = workflowConfigFor(probe);
    yield* lintWorkflow(root, config);
    yield* writeProjectFiles(root, { [WORKFLOW_PATH]: UPDATED_WORKFLOW_BODY });
    const updated = yield* lintWorkflow(root, config);

    expect(probe.countOf(WORKFLOW_PATH)).toBe(RECOMPUTED_EVALUATIONS);
    expect(messagesOf(updated)).toStrictEqual(["name: ci-updated|alpha|plain"]);
  }).pipe(Effect.scoped, services.runPromise));

test("invalidates cached results when rules or settings change", () =>
  Effect.gen(function* invalidatesConfig() {
    const root = yield* tempProjectWith("fu4-cache-config-", { [WORKFLOW_PATH]: WORKFLOW_BODY });
    const probe = makeProbe();
    const baseConfig = workflowConfigFor(probe);
    yield* lintWorkflow(root, baseConfig);
    const afterRuleChange = yield* lintWorkflow(root, {
      ...baseConfig,
      rules: { "probe/probe-workflow": ["error", { suffix: "custom" }] },
    });
    const afterSettingsChange = yield* lintWorkflow(root, {
      ...baseConfig,
      settings: { zizmor: { online: false }, tag: "beta" },
    });

    expect(probe.countOf(WORKFLOW_PATH)).toBe(SUBSEQUENT_EVALUATIONS);
    expect(afterRuleChange).toMatchObject([
      { severity: "error", message: "name: ci|alpha|custom" },
    ]);
    expect(messagesOf(afterSettingsChange)).toStrictEqual(["name: ci|beta|plain"]);
  }).pipe(Effect.scoped, services.runPromise));

test("re-evaluates only changed workflows when other workflows hit the offline cache", () =>
  Effect.gen(function* partialCacheHit() {
    const root = yield* tempProjectWith("fu4-cache-partial-", {
      [WORKFLOW_PATH]: WORKFLOW_BODY,
      [SECONDARY_WORKFLOW_PATH]:
        "name: release\non: push\njobs:\n  pub:\n    runs-on: ubuntu-latest\n",
    });
    const probe = makeProbe();
    const config: Fu4Config = {
      plugins: { probe: probe.plugin },
      rules: { "probe/probe-workflow": "error" },
    };
    yield* lint({ root, files: [WORKFLOW_PATH, SECONDARY_WORKFLOW_PATH], config });
    yield* writeProjectFiles(root, { [SECONDARY_WORKFLOW_PATH]: UPDATED_WORKFLOW_BODY });
    const updated = yield* lint({ root, files: [WORKFLOW_PATH, SECONDARY_WORKFLOW_PATH], config });

    expect(probe.countOf(WORKFLOW_PATH)).toBe(INITIAL_EVALUATIONS);
    expect(probe.countOf(SECONDARY_WORKFLOW_PATH)).toBe(RECOMPUTED_EVALUATIONS);
    expect(messagesOf(updated)).toStrictEqual([
      "name: ci|unset|plain",
      "name: ci-updated|unset|plain",
    ]);
  }).pipe(Effect.scoped, services.runPromise));

test("invalidates cached results when read or parsed local files change", () =>
  Effect.gen(function* readAndParseDependencies() {
    const root = yield* tempProjectWith("fu4-cache-read-deps-", {
      [WORKFLOW_PATH]: WORKFLOW_BODY,
      "notes.txt": "note-v1",
      [LOCAL_ACTION_PATH]: "name: action-v1\n",
    });
    const probe = makeProbe();
    const config = localFilesConfigFor(probe);
    const initial = yield* lintWorkflow(root, config);
    yield* writeProjectFiles(root, { "notes.txt": "note-v2" });
    const afterReadChange = yield* lintWorkflow(root, config);
    yield* writeProjectFiles(root, { [LOCAL_ACTION_PATH]: "name: action-v2\n" });
    const afterParseChange = yield* lintWorkflow(root, config);

    expect([
      messagesOf(initial),
      messagesOf(afterReadChange),
      messagesOf(afterParseChange),
    ]).toStrictEqual([
      ["note-v1|missing-optional|name: action-v1|unbuilt"],
      ["note-v2|missing-optional|name: action-v1|unbuilt"],
      ["note-v2|missing-optional|name: action-v2|unbuilt"],
    ]);
    expect(probe.countOf(WORKFLOW_PATH)).toBe(SUBSEQUENT_EVALUATIONS);
  }).pipe(Effect.scoped, services.runPromise));

test("invalidates cached results when missing or exists-checked local files appear", () =>
  Effect.gen(function* existsDependencies() {
    const root = yield* tempProjectWith("fu4-cache-exists-deps-", {
      [WORKFLOW_PATH]: WORKFLOW_BODY,
      "notes.txt": "note-v1",
      [LOCAL_ACTION_PATH]: "name: action-v1\n",
    });
    const probe = makeProbe();
    const config = localFilesConfigFor(probe);
    yield* lintWorkflow(root, config);
    yield* writeProjectFiles(root, { "dist/index.js": "export {};\n" });
    const afterExistsChange = yield* lintWorkflow(root, config);
    yield* writeProjectFiles(root, { "optional.txt": "added-now" });
    const afterMissingCreated = yield* lintWorkflow(root, config);

    expect([messagesOf(afterExistsChange), messagesOf(afterMissingCreated)]).toStrictEqual([
      ["note-v1|missing-optional|name: action-v1|built"],
      ["note-v1|added-now|name: action-v1|built"],
    ]);
    expect(probe.countOf(WORKFLOW_PATH)).toBe(SUBSEQUENT_EVALUATIONS);
  }).pipe(Effect.scoped, services.runPromise));

test("bypasses cache for online runs, --online CLI configs, and lintText", () =>
  Effect.gen(function* bypassesOnlineAndText() {
    const root = yield* tempProjectWith("fu4-cache-online-", { [WORKFLOW_PATH]: WORKFLOW_BODY });
    const probe = makeProbe();
    const baseConfig = workflowConfigFor(probe);
    yield* lintWorkflow(root, withOnline(baseConfig));
    yield* lintWorkflow(root, cliFor(true).section({ fu4: baseConfig }));
    yield* lintText({ root, path: WORKFLOW_PATH, text: WORKFLOW_BODY, config: baseConfig });
    const cacheExists = yield* hasCacheDir(root);

    expect(cacheExists).toBe(false);
    expect(probe.countOf(WORKFLOW_PATH)).toBe(SUBSEQUENT_EVALUATIONS);
  }).pipe(Effect.scoped, services.runPromise));

test("does not read warm offline cache entries when online is true", () =>
  Effect.gen(function* skipsWarmCacheWhenOnline() {
    const root = yield* tempProjectWith("fu4-cache-online-read-", {
      [WORKFLOW_PATH]: WORKFLOW_BODY,
    });
    const probe = makeProbe();
    const baseConfig = workflowConfigFor(probe);
    yield* lint({ root, files: [WORKFLOW_PATH], config: baseConfig });
    yield* lint({ root, files: [WORKFLOW_PATH], config: baseConfig });
    yield* lint({ root, files: [WORKFLOW_PATH], config: withOnline(baseConfig) });

    expect(probe.countOf(WORKFLOW_PATH)).toBe(RECOMPUTED_EVALUATIONS);
  }).pipe(Effect.scoped, services.runPromise));

test("caches recommended() offline diagnostics and invalidates when a referenced local action changes", () =>
  Effect.gen(function* recommendedCaching() {
    const root = yield* tempProjectWith("fu4-cache-recommended-", {
      [WORKFLOW_PATH]: RECOMMENDED_WORKFLOW_BODY,
      [LOCAL_ACTION_PATH]: LOCAL_ACTION_WITH_INPUT,
    });
    const config = cliFor(false).section({ fu4: recommended() });
    const initial = yield* lint({ root, files: [WORKFLOW_PATH], config });
    const repeated = yield* lint({ root, files: [WORKFLOW_PATH], config });
    yield* writeProjectFiles(root, { [LOCAL_ACTION_PATH]: LOCAL_ACTION_WITHOUT_INPUT });
    const afterActionEdit = yield* lint({ root, files: [WORKFLOW_PATH], config });

    expect(repeated).toStrictEqual(initial);
    expect(hasActionlintAction(initial)).toBe(false);
    expect(hasActionlintAction(afterActionEdit)).toBe(true);
  }).pipe(Effect.scoped, services.runPromise));
