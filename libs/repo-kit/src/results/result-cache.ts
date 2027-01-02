import { arch, platform, version } from "node:process";

import { JSON_EXTENSION } from "@r_masseater/glossary";
import { Array as Arr, Clock, Effect, Option, Schema, pipe } from "effect";

import { lockedPackages } from "#/locked-packages.ts";
import { implementationFingerprint } from "#/project/index.ts";
import { cacheDirectoryOf, RepositoryFiles } from "#/repository-files.ts";

import { changedDirectories, isBefore } from "./changed-directories.ts";
import { contentIdsOf } from "./content-ids.ts";
import type { ContentId } from "./content-ids.ts";
import { answerOf } from "./recorded-files.ts";
import { ProbeSchema, probeKeyOf } from "./unit-inputs.ts";
import type { Probe, UnitInputs } from "./unit-inputs.ts";

/** @hime5 repo-kit.result-cache.tool-directory */
const TOOL_DIRECTORY = "repo-kit";

/** @hime5 repo-kit.result-cache.results-directory */
const RESULTS_DIRECTORY = "results";

/** @hime5 repo-kit.result-cache.separator */
const SEPARATOR = "\n";

/** @hime5 repo-kit.result-cache.read-concurrency */
const READ_CONCURRENCY = 16;

export interface ResultStore<Result> {
  readonly root: string;
  readonly tool: string;
  readonly salt: readonly string[];
  readonly codec: Schema.Codec<Result, string>;
}

export interface Computed<Result> {
  readonly result: Result;
  readonly inputs: Option.Option<UnitInputs>;
}

export type Compute<Result, Failure, Requirements> = (
  missing: readonly string[],
) => Effect.Effect<ReadonlyMap<string, Computed<Result>>, Failure, Requirements>;

/** @hime5 repo-kit.result-cache.identified-file */
const IdentifiedFile = Schema.Tuple([Schema.String, Schema.String]);

/** @hime5 repo-kit.result-cache.entry-json */
const EntryJson = Schema.fromJsonString(
  Schema.Struct({
    unit: Schema.String,
    environment: Schema.String,
    fileSets: Schema.Array(Schema.String),
    files: Schema.Array(IdentifiedFile),
    probes: Schema.Array(ProbeSchema),
    result: Schema.String,
  }),
);

type Entry = typeof EntryJson.Type;

/** @hime5 repo-kit.result-cache.run-state */
interface RunState {
  readonly root: string;
  readonly environment: string;
  readonly fileSet: Effect.Effect<string, never, RepositoryFiles>;
  readonly started: number;
}

/** @hime5 repo-kit.result-cache.observed */
interface Observed {
  readonly ids: ReadonlyMap<string, ContentId>;
  readonly answers: ReadonlyMap<string, string>;
  readonly fileSet: Option.Option<string>;
}

const entryFileOf = Effect.fn(function* entryFileOf<Result>(
  store: ResultStore<Result>,
  unit: string,
): Effect.fn.Return<string, never, RepositoryFiles> {
  const files = yield* RepositoryFiles;
  const name = yield* files.hash(unit);
  return files.join(
    store.root,
    ...cacheDirectoryOf(TOOL_DIRECTORY),
    RESULTS_DIRECTORY,
    store.tool,
    `${name}${JSON_EXTENSION}`,
  );
});

const environmentOf = Effect.fn(function* environmentOf<Result>(
  store: ResultStore<Result>,
): Effect.fn.Return<Option.Option<string>, never, RepositoryFiles> {
  const files = yield* RepositoryFiles;
  const packages = yield* lockedPackages(store.root);
  const kit = yield* implementationFingerprint(import.meta.filename);
  const parts = [store.tool, ...store.salt, kit, version, platform, arch];
  return yield* Option.match(packages, {
    onNone: () => Effect.succeedNone,
    onSome: (held) => files.hash(Arr.join([...parts, held], SEPARATOR)).pipe(Effect.asSome),
  });
});

const fileSetOf = Effect.fn(function* fileSetOf(
  root: string,
): Effect.fn.Return<string, never, RepositoryFiles> {
  const files = yield* RepositoryFiles;
  const listed = yield* files.listedFiles(root);
  return yield* files.hash(Arr.join(listed, SEPARATOR));
});

const storedEntry = <Result>(
  store: ResultStore<Result>,
  environment: string,
): ((unit: string) => Effect.Effect<Option.Option<Entry>, never, RepositoryFiles>) =>
  Effect.fn(function* readEntry(
    unit: string,
  ): Effect.fn.Return<Option.Option<Entry>, never, RepositoryFiles> {
    const files = yield* RepositoryFiles;
    const text = yield* entryFileOf(store, unit).pipe(Effect.flatMap(files.readFile));
    return pipe(
      text,
      Option.flatMap(Schema.decodeUnknownOption(EntryJson)),
      Option.filter((entry) => entry.unit === unit && entry.environment === environment),
    );
  });

const answersOf = Effect.fn(function* answersOf(
  probes: readonly Probe[],
): Effect.fn.Return<ReadonlyMap<string, string>, never, RepositoryFiles> {
  const files = yield* RepositoryFiles;
  const unique = [
    ...new Map(
      pipe(
        probes,
        Arr.map((probe) => [probeKeyOf(probe), probe]),
      ),
    ).values(),
  ];
  const answered = yield* Effect.forEach(unique, answerOf(files), {
    concurrency: READ_CONCURRENCY,
  });
  return new Map(pipe(unique, Arr.map(probeKeyOf), Arr.zip(answered)));
});

const idOf = (ids: ReadonlyMap<string, ContentId>, path: string): Option.Option<ContentId> =>
  Option.fromUndefinedOr(ids.get(path));

const filesHold =
  (observed: Observed) =>
  ([path, id]: readonly [string, string]): boolean =>
    Option.exists(idOf(observed.ids, path), (now) => now.id === id);

const holds =
  (observed: Observed) =>
  (entry: Entry): boolean =>
    pipe(
      entry.fileSets,
      Arr.every((held) => Option.contains(observed.fileSet, held)),
    ) &&
    pipe(entry.files, Arr.every(filesHold(observed))) &&
    pipe(
      entry.probes,
      Arr.every((probe) => observed.answers.get(probeKeyOf(probe)) === probe.answer),
    );

const filePathsOf = (entries: readonly Entry[]): readonly string[] =>
  pipe(
    entries,
    Arr.flatMap((entry) => entry.files),
    Arr.map(([path]) => path),
  );

const observedFor = Effect.fn(function* observedFor(
  state: RunState,
  entries: readonly Entry[],
): Effect.fn.Return<Observed, never, RepositoryFiles> {
  const ids = yield* contentIdsOf(state.root, filePathsOf(entries));
  const answers = yield* answersOf(
    pipe(
      entries,
      Arr.flatMap((entry) => entry.probes),
    ),
  );
  const needsFileSet = pipe(
    entries,
    Arr.some((entry) => Arr.isReadonlyArrayNonEmpty(entry.fileSets)),
  );
  const fileSet = yield* Effect.when(state.fileSet, Effect.succeed(needsFileSet));
  return { ids, answers, fileSet };
});

const decodedResult =
  <Result>(store: ResultStore<Result>) =>
  (entry: Entry): Effect.Effect<Option.Option<readonly [string, Result]>> =>
    Schema.decodeEffect(store.codec)(entry.result).pipe(
      Effect.map((result) => [entry.unit, result] as const),
      Effect.option,
    );

const heldResults = Effect.fn(function* heldResults<Result>(
  store: ResultStore<Result>,
  state: RunState,
  entries: readonly Entry[],
): Effect.fn.Return<ReadonlyMap<string, Result>, never, RepositoryFiles> {
  const observed = yield* observedFor(state, entries);
  const holding = pipe(entries, Arr.filter(holds(observed)));
  const decoded = yield* Effect.forEach(holding, decodedResult(store), {
    concurrency: READ_CONCURRENCY,
  });
  return new Map(Arr.getSomes(decoded));
});

/** @hime5 repo-kit.result-cache.disk */
interface Disk {
  readonly ids: ReadonlyMap<string, ContentId>;
  readonly settled: ReadonlySet<string>;
}

const settledFiles = (
  disk: Disk,
  inputs: UnitInputs,
): Option.Option<readonly (readonly [string, string])[]> =>
  Option.all(
    pipe(
      inputs.files,
      Arr.map((path) =>
        idOf(disk.ids, path).pipe(
          Option.filter(() => disk.settled.has(path)),
          Option.map((held) => [path, held.id] as const),
        ),
      ),
    ),
  );

interface SettledUnit<Result> {
  readonly unit: string;
  readonly result: Result;
  readonly inputs: UnitInputs;
  readonly files: readonly (readonly [string, string])[];
}

const settledUnit =
  (disk: Disk) =>
  <Result>([unit, computed]: readonly [string, Computed<Result>]): Option.Option<
    SettledUnit<Result>
  > =>
    pipe(
      computed.inputs,
      Option.flatMap((inputs) =>
        pipe(
          settledFiles(disk, inputs),
          Option.map((files) => ({ unit, result: computed.result, inputs, files })),
        ),
      ),
    );

const entryOf = <Result>(
  store: ResultStore<Result>,
  state: RunState,
): ((settled: SettledUnit<Result>) => Effect.Effect<Entry, never, RepositoryFiles>) =>
  Effect.fn(function* entry(
    settled: SettledUnit<Result>,
  ): Effect.fn.Return<Entry, never, RepositoryFiles> {
    const fileSets = yield* Effect.when(state.fileSet, Effect.succeed(settled.inputs.fileSet));
    const result = yield* Schema.encodeEffect(store.codec)(settled.result).pipe(Effect.orDie);
    return {
      unit: settled.unit,
      environment: state.environment,
      fileSets: Option.toArray(fileSets),
      files: settled.files,
      probes: settled.inputs.probes,
      result,
    };
  });

const keptEntry = <Result>(
  store: ResultStore<Result>,
  state: RunState,
  disk: Disk,
): ((
  computed: readonly [string, Computed<Result>],
) => Effect.Effect<void, never, RepositoryFiles>) =>
  Effect.fn(function* keepEntry(
    computed: readonly [string, Computed<Result>],
  ): Effect.fn.Return<void, never, RepositoryFiles> {
    const files = yield* RepositoryFiles;
    const [unit] = computed;
    const file = yield* entryFileOf(store, unit);
    yield* Option.match(settledUnit(disk)(computed), {
      onNone: () => files.removeFile(file),
      onSome: (settled) =>
        entryOf(
          store,
          state,
        )(settled).pipe(
          Effect.flatMap(Schema.encodeEffect(EntryJson)),
          Effect.orDie,
          Effect.flatMap((text) => files.writeFile(file, text)),
        ),
    });
  });

const inputFilesOf = <Result>(computed: ReadonlyMap<string, Computed<Result>>): readonly string[] =>
  pipe(
    [...computed.values()],
    Arr.flatMap((each) =>
      Option.match(each.inputs, {
        onNone: (): readonly string[] => [],
        onSome: (inputs) => inputs.files,
      }),
    ),
  );

const diskAfter = Effect.fn(function* diskAfter(
  state: RunState,
  paths: readonly string[],
): Effect.fn.Return<Disk, never, RepositoryFiles> {
  const files = yield* RepositoryFiles;
  const ids = yield* contentIdsOf(state.root, paths);
  const directories = pipe(
    paths,
    Arr.map((path) => files.dirname(path)),
  );
  const changed = yield* changedDirectories(state.started, directories);
  const wasSettled = isBefore(state.started);
  const settled = pipe(
    [...ids],
    Arr.filter(([path, { modified }]) => wasSettled(modified) && !changed.has(files.dirname(path))),
    Arr.map(([path]) => path),
  );
  return { ids, settled: new Set(settled) };
});

const remembered = <Result>(
  store: ResultStore<Result>,
  state: RunState,
  computed: ReadonlyMap<string, Computed<Result>>,
): Effect.Effect<void, never, RepositoryFiles> =>
  diskAfter(state, inputFilesOf(computed)).pipe(
    Effect.flatMap((disk) =>
      Effect.forEach([...computed], keptEntry(store, state, disk), {
        concurrency: READ_CONCURRENCY,
        discard: true,
      }),
    ),
  );

const runStateOf = Effect.fn(function* runStateOf(
  root: string,
  environment: string,
): Effect.fn.Return<RunState> {
  const started = yield* Clock.currentTimeMillis;
  const fileSet = yield* Effect.cached(fileSetOf(root));
  return { root, environment, fileSet, started };
});

const resultOf =
  <Result>(held: ReadonlyMap<string, Result>, computed: ReadonlyMap<string, Computed<Result>>) =>
  (unit: string): readonly Result[] =>
    Option.fromUndefinedOr(held.get(unit)).pipe(
      Option.orElse(() =>
        Option.map(Option.fromUndefinedOr(computed.get(unit)), (each) => each.result),
      ),
      Option.toArray,
    );

const resultsOf = <Result>(
  units: readonly string[],
  held: ReadonlyMap<string, Result>,
  computed: ReadonlyMap<string, Computed<Result>>,
): readonly Result[] => pipe(units, Arr.flatMap(resultOf(held, computed)));

const computedFor = <Result, Failure, Requirements>(
  state: RunState,
  missing: readonly string[],
  compute: Compute<Result, Failure, Requirements>,
): Effect.Effect<
  ReadonlyMap<string, Computed<Result>>,
  Failure,
  Requirements | RepositoryFiles
> => {
  if (!Arr.isReadonlyArrayNonEmpty(missing)) {
    return Effect.succeed(new Map());
  }
  return state.fileSet.pipe(Effect.andThen(compute(missing)));
};

interface CachedRun<Result, Failure, Requirements> {
  readonly store: ResultStore<Result>;
  readonly units: readonly string[];
  readonly compute: Compute<Result, Failure, Requirements>;
}

const cachedWith = <Result, Failure, Requirements>({
  store,
  units,
  compute,
}: CachedRun<Result, Failure, Requirements>): ((
  environment: string,
) => Effect.Effect<readonly Result[], Failure, Requirements | RepositoryFiles>) =>
  Effect.fn(function* cached(
    environment: string,
  ): Effect.fn.Return<readonly Result[], Failure, Requirements | RepositoryFiles> {
    const state = yield* runStateOf(store.root, environment);
    const entries = yield* Effect.forEach(units, storedEntry(store, environment), {
      concurrency: READ_CONCURRENCY,
    });
    const held = yield* heldResults(store, state, Arr.getSomes(entries));
    const missing = pipe(
      units,
      Arr.filter((unit) => !held.has(unit)),
    );
    const computed = yield* computedFor(state, missing, compute);
    yield* remembered(store, state, computed);
    return resultsOf(units, held, computed);
  });

const uncached = <Result, Failure, Requirements>({
  units,
  compute,
}: CachedRun<Result, Failure, Requirements>): Effect.Effect<
  readonly Result[],
  Failure,
  Requirements
> =>
  compute(units).pipe(
    Effect.map((computed) => resultsOf(units, new Map<string, Result>(), computed)),
  );

const cachedOrNot =
  <Result, Failure, Requirements>(run: CachedRun<Result, Failure, Requirements>) =>
  (
    environment: Option.Option<string>,
  ): Effect.Effect<readonly Result[], Failure, Requirements | RepositoryFiles> =>
    Option.match(environment, { onNone: () => uncached(run), onSome: cachedWith(run) });

export const cachedResults =
  <Result>(store: ResultStore<Result>) =>
  <Failure, Requirements>(
    units: readonly string[],
    compute: Compute<Result, Failure, Requirements>,
  ): Effect.Effect<readonly Result[], Failure, Requirements | RepositoryFiles> => {
    const run: CachedRun<Result, Failure, Requirements> = { store, units, compute };
    return environmentOf(store).pipe(Effect.flatMap(cachedOrNot(run)));
  };
