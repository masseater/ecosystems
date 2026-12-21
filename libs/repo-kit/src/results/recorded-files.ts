import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";

import { RepositoryFiles } from "#/repository-files.ts";

import { entriesAnswer, sourcesAnswer } from "./source-listing.ts";
import { PROBE_KIND, probeKeyOf } from "./unit-inputs.ts";
import type { Probe, ProbeKind, UnitInputs } from "./unit-inputs.ts";

/** @hime5 repo-kit.recorded-files.dependency-segment */
const DEPENDENCY_SEGMENT = "/node_modules/";

/** @hime5 repo-kit.recorded-files.virtual-prefixes */
const VIRTUAL_PREFIXES = ["/proc/", "/sys/", "/dev/"] as const;

/** @hime5 repo-kit.recorded-files.own-concurrency */
const OWN_CONCURRENCY = 16;

/** @hime5 repo-kit.recorded-files.answer-separator */
const ANSWER_SEPARATOR = "\n";

export interface Recorded<Value> {
  readonly value: Value;
  readonly inputs: Option.Option<UnitInputs>;
}

/** @hime5 repo-kit.recorded-files.input-log */
interface InputLog {
  readonly read: (file: string) => void;
  readonly probe: (probe: Probe) => void;
  readonly dependOnFileSet: () => void;
  readonly becomeOpaque: () => void;
  readonly taken: () => Option.Option<UnitInputs>;
}

const inputLog = (): InputLog => {
  const reads = new Set<string>();
  const probes = new Map<string, Probe>();
  const state = { fileSet: false, opaque: false };
  return {
    read: (file): void => {
      reads.add(file);
    },
    probe: (probe): void => {
      probes.getOrInsert(probeKeyOf(probe), probe);
    },
    dependOnFileSet: (): void => {
      state.fileSet = true;
    },
    becomeOpaque: (): void => {
      state.opaque = true;
    },
    taken: (): Option.Option<UnitInputs> =>
      Option.some({ files: [...reads], probes: [...probes.values()], fileSet: state.fileSet }).pipe(
        Option.filter(() => !state.opaque),
      ),
  };
};

const listed = (names: readonly string[]): string =>
  pipe(Arr.sort(names, Str.Order), Arr.join(ANSWER_SEPARATOR));

export const generatedProbeOf = (root: string, generated: readonly string[]): Probe => ({
  kind: PROBE_KIND.generated,
  path: root,
  answer: listed(generated),
});

const isDirectoryAnswer = (found: Option.Option<boolean>): string =>
  Option.match(found, { onNone: () => "none", onSome: String });

const linkAnswer = (found: Option.Option<string>): string => Option.getOrElse(found, () => "");

/** @hime5 repo-kit.recorded-files.askers */
const ASKERS: Readonly<
  Record<ProbeKind, (files: RepositoryFiles["Service"], path: string) => Effect.Effect<string>>
> = {
  exists: (files, path) => files.exists(path).pipe(Effect.map(String)),
  realPath: (files, path) => files.realPath(path),
  isDirectory: (files, path) => files.isDirectory(path).pipe(Effect.map(isDirectoryAnswer)),
  listing: (files, path) => files.readDirectory(path).pipe(Effect.map(listed)),
  walk: (files, path) => files.walkDirectory(path).pipe(Effect.map(listed)),
  size: (files, path) => files.fileSize(path).pipe(Effect.map(String)),
  link: (files, path) => files.readLink(path).pipe(Effect.map(linkAnswer)),
  generated: (files, path) => files.generatedFiles(path).pipe(Effect.map(listed)),
  entries: (files, path) => Effect.provideService(entriesAnswer(path), RepositoryFiles, files),
  sources: (files, path) => Effect.provideService(sourcesAnswer(path), RepositoryFiles, files),
};

export const answerOf =
  (files: RepositoryFiles["Service"]) =>
  (probe: Pick<Probe, "kind" | "path">): Effect.Effect<string> =>
    ASKERS[probe.kind](files, probe.path);

const probed =
  <Value>(log: InputLog, kind: ProbeKind, toAnswer: (value: Value) => string) =>
  (path: string, asked: Effect.Effect<Value>): Effect.Effect<Value> =>
    asked.pipe(
      Effect.tap((value) =>
        Effect.sync(() => {
          log.probe({ kind, path, answer: toAnswer(value) });
        }),
      ),
    );

const reading =
  (log: InputLog) =>
  <Value>(path: string, read: Effect.Effect<Value>): Effect.Effect<Value> =>
    Effect.sync(() => {
      log.read(path);
    }).pipe(Effect.andThen(read));

const marking =
  (mark: () => void) =>
  <Value>(asked: Effect.Effect<Value>): Effect.Effect<Value> =>
    Effect.sync(mark).pipe(Effect.andThen(asked));

const probingOperations = (
  files: RepositoryFiles["Service"],
  log: InputLog,
): Pick<
  RepositoryFiles["Service"],
  | "exists"
  | "realPath"
  | "isDirectory"
  | "readDirectory"
  | "walkDirectory"
  | "fileSize"
  | "readLink"
> => ({
  exists: (path) => probed(log, PROBE_KIND.exists, String)(path, files.exists(path)),
  realPath: (path) => probed(log, PROBE_KIND.realPath, String)(path, files.realPath(path)),
  isDirectory: (path) =>
    probed(log, PROBE_KIND.isDirectory, isDirectoryAnswer)(path, files.isDirectory(path)),
  readDirectory: (path) => probed(log, PROBE_KIND.listing, listed)(path, files.readDirectory(path)),
  walkDirectory: (path) => probed(log, PROBE_KIND.walk, listed)(path, files.walkDirectory(path)),
  fileSize: (path) => probed(log, PROBE_KIND.size, String)(path, files.fileSize(path)),
  readLink: (path) => probed(log, PROBE_KIND.link, linkAnswer)(path, files.readLink(path)),
});

const readingOperations = (
  files: RepositoryFiles["Service"],
  log: InputLog,
): Pick<RepositoryFiles["Service"], "readFile" | "hashFile" | "stamp"> => ({
  readFile: (path) => reading(log)(path, files.readFile(path)),
  hashFile: (path) => reading(log)(path, files.hashFile(path)),
  stamp: (path) => reading(log)(path, files.stamp(path)),
});

const listingOperations = (
  files: RepositoryFiles["Service"],
  log: InputLog,
): Pick<RepositoryFiles["Service"], "listedFiles" | "matchingFiles"> => {
  const onFileSet = marking(log.dependOnFileSet);
  return {
    listedFiles: (root) => onFileSet(files.listedFiles(root)),
    matchingFiles: (root, pathspecs) => onFileSet(files.matchingFiles(root, pathspecs)),
  };
};

const generatedOperations = (
  files: RepositoryFiles["Service"],
  log: InputLog,
): Pick<RepositoryFiles["Service"], "generatedFiles"> => ({
  generatedFiles: (root) =>
    probed(log, PROBE_KIND.generated, listed)(root, files.generatedFiles(root)),
});

const opaqueOperations = (
  files: RepositoryFiles["Service"],
  log: InputLog,
): Pick<
  RepositoryFiles["Service"],
  | "ownedFiles"
  | "linkedFiles"
  | "trackedFiles"
  | "ignoredFiles"
  | "ignoredPaths"
  | "changedFiles"
  | "gitOutput"
  | "readAtRevision"
  | "mergeBase"
  | "originUrl"
  | "history"
  | "commitMessages"
  | "committedAt"
> => {
  const opaque = marking(log.becomeOpaque);
  return {
    ownedFiles: (root) => opaque(files.ownedFiles(root)),
    linkedFiles: (root) => opaque(files.linkedFiles(root)),
    trackedFiles: (root, pathspecs) => opaque(files.trackedFiles(root, pathspecs)),
    ignoredFiles: (root, pathspecs) => opaque(files.ignoredFiles(root, pathspecs)),
    ignoredPaths: (root, paths) => opaque(files.ignoredPaths(root, paths)),
    changedFiles: (root, revision) => opaque(files.changedFiles(root, revision)),
    gitOutput: (root, args) => opaque(files.gitOutput(root, args)),
    readAtRevision: (root, revision, name) => opaque(files.readAtRevision(root, revision, name)),
    mergeBase: (root, revision) => opaque(files.mergeBase(root, revision)),
    originUrl: (root) => opaque(files.originUrl(root)),
    history: (root) => opaque(files.history(root)),
    commitMessages: (root, revision) => opaque(files.commitMessages(root, revision)),
    committedAt: (root, name) => opaque(files.committedAt(root, name)),
  };
};

const unrecordedOperations = (
  files: RepositoryFiles["Service"],
): Pick<
  RepositoryFiles["Service"],
  "writeFile" | "removeFile" | "hash" | "join" | "resolve" | "relative" | "dirname" | "basename"
> => ({
  writeFile: files.writeFile,
  removeFile: files.removeFile,
  hash: files.hash,
  join: files.join,
  resolve: files.resolve,
  relative: files.relative,
  dirname: files.dirname,
  basename: files.basename,
});

const recordingFiles = (
  files: RepositoryFiles["Service"],
  log: InputLog,
): RepositoryFiles["Service"] =>
  RepositoryFiles.of({
    ...unrecordedOperations(files),
    ...probingOperations(files, log),
    ...readingOperations(files, log),
    ...listingOperations(files, log),
    ...generatedOperations(files, log),
    ...opaqueOperations(files, log),
  });

const isVirtual = (path: string): boolean =>
  pipe(
    VIRTUAL_PREFIXES,
    Arr.some((prefix) => Str.startsWith(prefix)(path)),
  );

const isDependencyPath = (path: string): boolean => Str.includes(DEPENDENCY_SEGMENT)(`${path}/`);

const realDirectoriesOf = (
  files: RepositoryFiles["Service"],
  paths: readonly string[],
): Effect.Effect<ReadonlyMap<string, string>> => {
  const directories = new Set(
    pipe(
      paths,
      Arr.filter(isDependencyPath),
      Arr.map((path) => files.dirname(path)),
    ),
  );
  return Effect.forEach(
    directories,
    (directory) => files.realPath(directory).pipe(Effect.map((real) => [directory, real] as const)),
    { concurrency: OWN_CONCURRENCY },
  ).pipe(Effect.map((pairs) => new Map(pairs)));
};

const isOwnIn =
  (files: RepositoryFiles["Service"], real: ReadonlyMap<string, string>) =>
  (path: string): boolean => {
    if (isVirtual(path)) {
      return false;
    }
    if (!isDependencyPath(path)) {
      return true;
    }
    const directory = files.dirname(path);
    return !isDependencyPath(real.get(directory) ?? directory);
  };

export const ownInputs = (inputs: UnitInputs): Effect.Effect<UnitInputs, never, RepositoryFiles> =>
  Effect.gen(function* keepOwnInputs() {
    const files = yield* RepositoryFiles;
    const probePaths = pipe(
      inputs.probes,
      Arr.map((probe) => probe.path),
    );
    const real = yield* realDirectoriesOf(files, [...inputs.files, ...probePaths]);
    const isOwn = isOwnIn(files, real);
    return {
      files: pipe(inputs.files, Arr.filter(isOwn)),
      probes: pipe(
        inputs.probes,
        Arr.filter((probe) => isOwn(probe.path)),
      ),
      fileSet: inputs.fileSet,
    };
  });

export const recordedInputs = <Value, Failure, Requirements>(
  effect: Effect.Effect<Value, Failure, Requirements>,
): Effect.Effect<Recorded<Value>, Failure, Requirements | RepositoryFiles> =>
  Effect.gen(function* recordInputs() {
    const files = yield* RepositoryFiles;
    const log = inputLog();
    const value = yield* Effect.provideService(effect, RepositoryFiles, recordingFiles(files, log));
    const inputs = yield* Option.match(log.taken(), {
      onNone: () => Effect.succeedNone,
      onSome: (taken) => ownInputs(taken).pipe(Effect.asSome),
    });
    return { value, inputs };
  });
