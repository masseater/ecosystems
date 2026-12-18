import { callAddon, notUtf8, traceparent } from "@r_masseater/lint-host";
import { Array as Arr, Effect, Option, pipe } from "effect";

import { INPUT_KIND } from "#/config/index.ts";
import type { Diagnostic, Fu4Config, InputKind } from "#/config/index.ts";
import { failedWith } from "#/errors.ts";
import { native, sourceView } from "#/native/index.ts";
import type { CacheLookupResult, CacheStoreEntry, Native, ParsedFile } from "#/native/index.ts";
import { activeRules, flattenConfig, isIgnored } from "#/rule/index.ts";
import type { ActiveRule } from "#/rule/index.ts";
import { ordered, runFile } from "#/run-rules/index.ts";
import { kindOf, sourceOf } from "#/source/index.ts";

import {
  CACHE_DIRECTORY,
  CODE_DIRECTORY,
  decodeDiagnostics,
  encodeDiagnostics,
  isOnlineSettings,
  serializeRulesAndSettings,
} from "./cache.ts";
import { projectOf, projectTrackerOf, scriptParser } from "./project.ts";
import type { ProjectTracker, TrackedProject } from "./project.ts";

/** @hime5 fu4.lint.lint-input */
export interface LintInput {
  readonly root: string;
  readonly files: readonly string[];
  readonly config?: Fu4Config;
}

/** @hime5 fu4.lint.lint-text-input */
export interface LintTextInput {
  readonly root: string;
  readonly path: string;
  readonly text: string;
  readonly kind?: InputKind;
  readonly config?: Fu4Config;
}

/** @hime5 fu4.lint.lint-run */
interface LintRun {
  readonly root: string;
  readonly config: Fu4Config;
  readonly addon: Native;
  readonly targets: readonly string[];
}

/** @hime5 fu4.lint.prepared-target */
interface PreparedTarget {
  readonly path: string;
  readonly rules: readonly ActiveRule[];
  readonly serialized: Option.Option<string>;
}

/** @hime5 fu4.lint.miss-metadata */
interface MissMetadata {
  readonly rules: readonly ActiveRule[];
  readonly key: Option.Option<string>;
}

/** @hime5 fu4.lint.cache-partition */
interface CachePartition {
  readonly hits: readonly Diagnostic[];
  readonly missPaths: readonly string[];
  readonly missMeta: ReadonlyMap<string, MissMetadata>;
}

/** @hime5 fu4.lint.miss-lint-context */
interface MissLintContext {
  readonly run: LintRun;
  readonly tracker: ProjectTracker;
  readonly missMeta: ReadonlyMap<string, MissMetadata>;
  readonly recordStore: (entry: CacheStoreEntry) => void;
}

/** @hime5 fu4.lint.concurrent */
const CONCURRENT = { concurrency: "unbounded" } as const;

const targetsOf = (config: Fu4Config, files: readonly string[]): readonly string[] =>
  pipe(
    files,
    Arr.filter((file) => Option.isSome(kindOf(file)) && !isIgnored(config)(file)),
  );

const parsedFiles = Effect.fn("fu4.parse")(function* parsedFiles(
  root: string,
  targets: readonly string[],
) {
  const parent = yield* traceparent;
  return yield* callAddon({
    addon: native,
    name: "fu4",
    files: targets.length,
    call: (loaded): readonly ParsedFile[] =>
      loaded.parsePaths(root, targets, { traceparent: Option.getOrUndefined(parent) }),
    failWith: failedWith,
  });
});

const lintUncached = Effect.fn("fu4.lint.uncached")(function* lintUncached(run: LintRun) {
  if (Arr.isReadonlyArrayEmpty(run.targets)) {
    return [];
  }
  const parsed = yield* parsedFiles(run.root, run.targets);
  const project = projectOf(run.root, run.addon);
  const settings = run.config.settings ?? {};
  const lintOne = (file: ParsedFile): ReturnType<typeof runFile> =>
    Option.match(Option.fromUndefinedOr(file.source), {
      onNone: () => Effect.succeed([notUtf8("fu4")(file.path)]),
      onSome: (source) =>
        runFile({
          path: file.path,
          kind: Option.getOrThrow(kindOf(file.path)),
          source: sourceOf(sourceView(source)),
          rules: activeRules(run.config)(file.path),
          settings,
          project,
          parseScript: scriptParser(run.addon),
        }),
    });
  const results = yield* Effect.forEach(parsed, lintOne, CONCURRENT);
  return ordered(Arr.flatten(results));
});

const prepareTargets = (run: LintRun): readonly PreparedTarget[] => {
  const settings = run.config.settings ?? {};
  return pipe(
    run.targets,
    Arr.map((file) => {
      const rules = activeRules(run.config)(file);
      return { path: file, rules, serialized: serializeRulesAndSettings(rules, settings) };
    }),
  );
};

const lookupOutcomes = (
  run: LintRun,
  prepared: readonly PreparedTarget[],
  parentTrace: string | undefined,
): ReadonlyMap<string, CacheLookupResult> => {
  const lookupEntries = pipe(
    prepared,
    Arr.flatMap((entry) =>
      entry.serialized.pipe(
        Option.map((serialized) => ({ entry, serialized })),
        Option.toArray,
      ),
    ),
  );
  if (Arr.isReadonlyArrayEmpty(lookupEntries)) {
    return new Map();
  }
  const results = run.addon.lookupCache({
    cacheDir: `${run.root}/${CACHE_DIRECTORY}`,
    root: run.root,
    buildDigest: run.addon.buildDigest(CODE_DIRECTORY),
    requests: pipe(
      lookupEntries,
      Arr.map(({ entry, serialized }) => ({ path: entry.path, config: serialized })),
    ),
    traceparent: parentTrace,
  });
  return new Map(
    pipe(
      Arr.zip(lookupEntries, results),
      Arr.map(([{ entry }, outcome]): readonly [string, CacheLookupResult] => [
        entry.path,
        outcome,
      ]),
    ),
  );
};

const decodedOutcomeOf = (
  outcome: Option.Option<CacheLookupResult>,
): Option.Option<readonly Diagnostic[]> =>
  outcome.pipe(
    Option.flatMap((found) => Option.fromUndefinedOr(found.diagnosticsJson)),
    Option.flatMap(decodeDiagnostics),
  );

const keyOutcomeOf = (outcome: Option.Option<CacheLookupResult>): Option.Option<string> =>
  outcome.pipe(Option.flatMap((found) => Option.fromUndefinedOr(found.key)));

const partitionCacheResults = (
  prepared: readonly PreparedTarget[],
  outcomes: ReadonlyMap<string, CacheLookupResult>,
): CachePartition => {
  const hits: Diagnostic[] = [];
  const missPaths: string[] = [];
  const missMeta = new Map<string, MissMetadata>();
  for (const entry of prepared) {
    const outcome = Option.fromUndefinedOr(outcomes.get(entry.path));
    outcome.pipe(
      decodedOutcomeOf,
      Option.match({
        onSome: (diagnostics) => {
          hits.push(...diagnostics);
        },
        onNone: () => {
          missPaths.push(entry.path);
          missMeta.set(entry.path, { rules: entry.rules, key: keyOutcomeOf(outcome) });
        },
      }),
    );
  }
  return { hits, missPaths, missMeta };
};

const storeMissResult =
  (context: MissLintContext, meta: Option.Option<MissMetadata>, tracked: TrackedProject) =>
  (found: readonly Diagnostic[]): Effect.Effect<void> =>
    Effect.sync(() => {
      const cacheKey = meta.pipe(Option.flatMap((entry) => entry.key));
      const encoded = encodeDiagnostics(found);
      if (Option.isSome(cacheKey) && Option.isSome(encoded)) {
        context.recordStore({
          key: cacheKey.value,
          diagnosticsJson: encoded.value,
          dependencies: tracked.dependencies(),
        });
      }
    });

const lintMissOf =
  (context: MissLintContext) =>
  (file: ParsedFile): ReturnType<typeof runFile> =>
    Option.match(Option.fromUndefinedOr(file.source), {
      onNone: () => Effect.succeed([notUtf8("fu4")(file.path)]),
      onSome: (source) => {
        const tracked = context.tracker.forFile();
        const meta = Option.fromUndefinedOr(context.missMeta.get(file.path));
        const rules = Option.match(meta, {
          onNone: () => activeRules(context.run.config)(file.path),
          onSome: (found) => found.rules,
        });
        return runFile({
          path: file.path,
          kind: Option.getOrThrow(kindOf(file.path)),
          source: sourceOf(sourceView(source)),
          rules,
          settings: context.run.config.settings ?? {},
          project: tracked.project,
          parseScript: scriptParser(context.run.addon),
        }).pipe(Effect.tap(storeMissResult(context, meta, tracked)));
      },
    });

const runMisses = Effect.fn("fu4.lint.misses")(function* runMisses(
  run: LintRun,
  partition: CachePartition,
  parentTrace: string | undefined,
) {
  const parsed = yield* parsedFiles(run.root, partition.missPaths);
  const toStore: CacheStoreEntry[] = [];
  const context: MissLintContext = {
    run,
    tracker: projectTrackerOf(run.root, run.addon),
    missMeta: partition.missMeta,
    recordStore: (entry) => {
      toStore.push(entry);
    },
  };
  const missResults = yield* Effect.forEach(parsed, lintMissOf(context), CONCURRENT);
  if (Arr.isReadonlyArrayNonEmpty(toStore)) {
    run.addon.storeCache({
      cacheDir: `${run.root}/${CACHE_DIRECTORY}`,
      entries: toStore,
      traceparent: parentTrace,
    });
  }
  return Arr.flatten(missResults);
});

const lintCached = Effect.fn("fu4.lint.cached")(function* lintCached(run: LintRun) {
  if (Arr.isReadonlyArrayEmpty(run.targets)) {
    return [];
  }
  const parent = yield* traceparent;
  const parentTrace = Option.getOrUndefined(parent);
  const prepared = prepareTargets(run);
  const partition = partitionCacheResults(prepared, lookupOutcomes(run, prepared, parentTrace));
  if (Arr.isReadonlyArrayEmpty(partition.missPaths)) {
    return ordered(partition.hits);
  }
  const missDiagnostics = yield* runMisses(run, partition, parentTrace);
  return ordered([...partition.hits, ...missDiagnostics]);
});

export const lint = Effect.fn("fu4.lint")(function* lint(input: LintInput) {
  const config = flattenConfig(input.config ?? {});
  const addon = yield* native;
  const run: LintRun = {
    root: input.root,
    config,
    addon,
    targets: targetsOf(config, input.files),
  };
  if (isOnlineSettings(config.settings ?? {})) {
    return yield* lintUncached(run);
  }
  return yield* lintCached(run);
});

const kindFor = (input: LintTextInput): InputKind =>
  pipe(
    Option.fromNullishOr(input.kind),
    Option.orElse(() => kindOf(input.path)),
    Option.getOrElse((): InputKind => INPUT_KIND.workflow),
  );

export const lintText = Effect.fn("fu4.lintText")(function* lintText(input: LintTextInput) {
  const config = flattenConfig(input.config ?? {});
  const addon = yield* native;
  const source = sourceOf(sourceView(addon.parseText(input.text)));
  const results = yield* runFile({
    path: input.path,
    kind: kindFor(input),
    source,
    rules: activeRules(config)(input.path),
    settings: config.settings ?? {},
    project: projectOf(input.root, addon),
    parseScript: scriptParser(addon),
  });
  return ordered(results);
});
