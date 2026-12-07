import { homedir } from "node:os";

import { betterleaks } from "@r_masseater/h56m/presets";
import {
  Array as Arr,
  Console,
  DateTime,
  Effect,
  FileSystem,
  Match,
  Path,
  Record as Rec,
  Schema,
  String as Str,
  pipe,
} from "effect";
import { Command, Flag } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import type { Case, Context, Family } from "#/bench/index.ts";
import {
  markdownCases,
  markdownConfig,
  secretCases,
  structureCases,
  structureConfig,
  workflowCases,
} from "#/define-cases/index.ts";
import { measureCase } from "#/measure-case/index.ts";
import { NODE_COMMIT, installNpmTools, prepareCorpora } from "#/prepare-corpora/index.ts";
import type { Corpus } from "#/prepare-corpora/index.ts";
import { rowsOf, sectionOf } from "#/report-results/index.ts";

/**
 * Linter families in the order their sections appear in the benchmark report.
 * @hime5 lint-bench.cli.families
 */
const FAMILIES: readonly Family[] = ["markdown", "structure", "workflows", "secrets"];

/**
 * Every benchmark case of all families, filtered later by the families asked for on the command
 * line.
 * @hime5 lint-bench.cli.cases
 */
const CASES: readonly Case[] = [
  ...markdownCases,
  ...structureCases,
  ...workflowCases,
  ...secretCases,
];

/**
 * Section heading of each family in the Markdown report, naming the masseater linter it measures.
 * @hime5 lint-bench.cli.titles
 */
const TITLES: Readonly<Record<Family, string>> = {
  markdown: "Markdown (y8)",
  structure: "Structure and dependencies (wism)",
  workflows: "GitHub Actions (fu4)",
  secrets: "Secrets (h56m)",
};

/**
 * Milliseconds per second, converting the per-case time budget given in seconds.
 * @hime5 lint-bench.cli.millis
 */
const MILLIS = 1000;

/**
 * Exit code showing that dropping the page cache worked, so cold runs can start without it.
 * @hime5 lint-bench.cli.success
 */
const SUCCESS = 0;

/**
 * Least number of family flags accepted, so leaving them all out measures every family.
 * @hime5 lint-bench.cli.any-count
 */
const ANY_COUNT = 0;

/**
 * Time one case may spend on its runs when no budget is passed.
 * @hime5 lint-bench.cli.default-budget-seconds
 */
const DEFAULT_BUDGET_SECONDS = 60;

/**
 * Conditions a benchmark was measured under: when, on what machine, at which commits and whether
 * caches were dropped.
 */
const Meta = Schema.Struct({
  measuredAt: Schema.String,
  machine: Schema.String,
  ownCommit: Schema.String,
  nodeCommit: Schema.String,
  pageCacheDropped: Schema.Boolean,
});

/** Shape of results.json: the measurement conditions and every measured row. */
const Results = Schema.Struct({ meta: Meta, rows: Schema.Array(Schema.Unknown) });

/** Serializes the measurement conditions and rows into the text written to results.json. */
const encodeResults = Schema.encodeEffect(Schema.fromJsonString(Results));

/** Checkouts the cases lint: this repository's own corpus, nodejs/node, and the repository root. */
type Corpora = Readonly<{ own: Corpus; node: Corpus; repository: Corpus }>;

/** Conditions and rows that both results files are written from. */
type Report = Readonly<{ meta: typeof Meta.Type; rows: ReturnType<typeof rowsOf> }>;

/** Command-line choices of a run: families to measure, per-case budget and output directory. */
type Input = Readonly<{ family: readonly string[]; budget: number; out: string }>;

/**
 * Workspaces under libs whose bin scripts the benchmark runs.
 * @hime5 lint-bench.cli.linters
 */
const LINTERS = ["y8", "wism", "fu4", "h56m"];

/** Maps each measured linter to the path of its bin script in the repository. */
const binsOf = (path: Path.Path, repository: string): Readonly<Record<string, string>> =>
  pipe(
    LINTERS,
    Arr.map((name): readonly [string, string] => [
      name,
      path.join(repository, "libs", name, "bin", `${name}.ts`),
    ]),
    Rec.fromEntries,
  );

/**
 * Tries to drop the kernel page cache and tells whether it worked, so cold runs say what was
 * cleared.
 * @hime5 lint-bench.cli.can-drop-caches
 */
const canDropCaches = Effect.gen(function* canDrop() {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const code = yield* spawner.exitCode(
    ChildProcess.make("bash", ["-c", "sync; echo 3 > /proc/sys/vm/drop_caches"]),
  );
  return code === SUCCESS;
}).pipe(Effect.orElseSucceed(() => false));

/**
 * Finds the root of the git checkout the benchmark runs from.
 * @hime5 lint-bench.cli.repository-root
 */
const repositoryOf = Effect.gen(function* repository() {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const output = yield* spawner.string(ChildProcess.make("git", ["rev-parse", "--show-toplevel"]));
  return Str.trim(output);
});

/** Picks the checkout a case lints from what the case asks for. */
const corpusOf =
  (corpora: Corpora) =>
  (benchCase: Case): Corpus =>
    Match.value(benchCase).pipe(
      Match.when({ repositoryRoot: true }, () => corpora.repository),
      Match.when({ corpus: "nodejs/node" }, () => corpora.node),
      Match.orElse(() => corpora.own),
    );

/** Keeps a case when no families were asked for or when its family was. */
const chosenBy =
  (families: readonly string[]) =>
  (benchCase: Case): boolean =>
    Arr.isReadonlyArrayEmpty(families) || Arr.contains(families, benchCase.family);

/** Words for the report saying which caches a cold run cleared. */
const coldNote = (dropCaches: boolean): string =>
  Match.value(dropCaches).pipe(
    Match.when(true, () => "drop the page cache and the tools' caches"),
    Match.orElse(() => "drop the tools' caches"),
  );

/**
 * Writes the Markdown report, one section per family that has rows, below a header naming the
 * conditions.
 */
const reportOf = ({ meta, rows }: Report): string =>
  pipe(
    FAMILIES,
    Arr.filter((family) =>
      pipe(
        rows,
        Arr.some((row) => row.family === family),
      ),
    ),
    Arr.map((family) => `## ${TITLES[family]}\n\n${sectionOf(rows)(family)}`),
    Arr.join("\n\n"),
    (body) =>
      `# Lint benchmark\n\nMeasured ${meta.measuredAt} on ${meta.machine}. masseater.dev at ${meta.ownCommit}, nodejs/node at ${meta.nodeCommit}. Cold runs ${coldNote(meta.pageCacheDropped)} first.\n\n${body}\n`,
  );

/**
 * Everything prepared once before measuring: corpora, the npm tools, config files, cache dropping
 * and linter scripts.
 */
type Setup = Readonly<{
  corpora: Corpora;
  npm: string;
  config: Readonly<Record<string, string>>;
  dropCaches: boolean;
  bins: Readonly<Record<string, string>>;
}>;

/** Prepares the corpora, installs the npm tools and collects config paths before any case runs. */
const setup = Effect.fn("lint-bench.setup")(function* setup() {
  const path = yield* Path.Path;
  const repository = yield* repositoryOf;
  const cache = path.join(homedir(), ".cache", "lint-bench");
  const corpora = yield* prepareCorpora(repository, cache);
  const tools = yield* installNpmTools(cache, { ...markdownConfig, ...structureConfig });
  const dropCaches = yield* canDropCaches;
  const config = {
    ...tools.config,
    "fu4-presets": path.join(repository, "libs", "fu4", "src", "app", "presets", "index.ts"),
    "h56m-presets": path.join(repository, "libs", "h56m", "src", "app", "presets", "index.ts"),
    "betterleaks.toml": betterleaks,
  };
  return {
    corpora,
    npm: tools.npm,
    config,
    dropCaches,
    bins: binsOf(path, repository),
  } satisfies Setup;
});

/**
 * Runs one benchmark case against its corpus within the time budget and logs which case is running.
 */
const measureOne = Effect.fn("lint-bench.case")(function* measureOne(
  prepared: Setup,
  budget: number,
  benchCase: Case,
) {
  const corpus = corpusOf(prepared.corpora)(benchCase);
  const context: Context = {
    corpus: corpus.root,
    base: corpus.base,
    npm: prepared.npm,
    bins: prepared.bins,
    config: prepared.config,
  };
  yield* Console.log(`${benchCase.family} ${benchCase.corpus} ${benchCase.tool}`);
  return yield* measureCase(benchCase, context, {
    budgetMillis: budget * MILLIS,
    dropCaches: prepared.dropCaches,
  });
});

/** Records when and where the measurement ran and at which commits. */
const metaOf = Effect.fn("lint-bench.meta")(function* metaOf(prepared: Setup) {
  const now = yield* DateTime.now;
  return {
    measuredAt: DateTime.formatIso(now),
    machine: `${process.platform} ${process.arch}, ${navigator.hardwareConcurrency} CPUs`,
    ownCommit: prepared.corpora.own.commit,
    nodeCommit: NODE_COMMIT,
    pageCacheDropped: prepared.dropCaches,
  };
});

/** Writes results.json and results.md into the output directory and prints the Markdown. */
const writeResults = Effect.fn("lint-bench.write")(function* writeResults(
  directory: string,
  results: Report,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const out = path.resolve(directory);
  const json = yield* encodeResults(results);
  const markdown = reportOf(results);
  yield* fileSystem.makeDirectory(out, { recursive: true });
  yield* fileSystem.writeFileString(path.join(out, "results.json"), json);
  yield* fileSystem.writeFileString(path.join(out, "results.md"), markdown);
  yield* Console.log(markdown);
});

/** Prepares once, measures the chosen cases one at a time, and writes the results. */
const run = Effect.fn("lint-bench.run")(function* run(input: Input) {
  const prepared = yield* setup();
  const chosen = pipe(CASES, Arr.filter(chosenBy(input.family)));
  const measurements = yield* Effect.forEach(
    chosen,
    (benchCase) => measureOne(prepared, input.budget, benchCase),
    { concurrency: 1 },
  );
  const meta = yield* metaOf(prepared);
  yield* writeResults(input.out, { meta, rows: rowsOf(measurements) });
});

/**
 * The `lint-bench` command that times masseater's linters against other tools on real corpora.
 * @internal
 * @hime5 lint-bench.cli.command
 */
export const cli = Command.make(
  "lint-bench",
  {
    family: Flag.String("family").pipe(Flag.atLeast(ANY_COUNT)),
    budget: Flag.Int("budget").pipe(Flag.withDefault(DEFAULT_BUDGET_SECONDS)),
    out: Flag.String("out").pipe(Flag.withDefault("results")),
  },
  run,
);
