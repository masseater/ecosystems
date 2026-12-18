import { Array as Arr, Option, Order, pipe } from "effect";

import type { Project, ScriptLanguage, Source } from "#/config/index.ts";
import { sourceView } from "#/native/index.ts";
import type { CacheDependencyInput, Native } from "#/native/index.ts";
import { sourceOf } from "#/source/index.ts";

/** @hime5 fu4.project.tracked-project */
export interface TrackedProject {
  readonly project: Project;
  readonly dependencies: () => readonly CacheDependencyInput[];
}

/** @hime5 fu4.project.project-tracker */
export interface ProjectTracker {
  readonly forFile: () => TrackedProject;
}

/** @hime5 fu4.project.shared-project-readers */
interface SharedReaders {
  readonly root: string;
  readonly exists: (file: string) => boolean;
  readonly read: (file: string) => Option.Option<string>;
  readonly hash: (file: string) => Option.Option<string>;
  readonly parse: (file: string) => Option.Option<Source>;
}

const byDependencyOrder: Order.Order<CacheDependencyInput> = Order.combineAll([
  Order.mapInput(Order.String, (dependency: CacheDependencyInput) => dependency.path),
  Order.mapInput(Order.String, (dependency: CacheDependencyInput) => dependency.kind),
]);

const memoized = <Output>(compute: (file: string) => Output): ((file: string) => Output) => {
  const store = new Map<string, Output>();
  const load = (file: string): Output => {
    const computed = compute(file);
    store.set(file, computed);
    return computed;
  };
  return (file) => Option.getOrElse(Option.fromUndefinedOr(store.get(file)), () => load(file));
};

const readDependencyOf = (file: string, digest: Option.Option<string>): CacheDependencyInput =>
  Option.match(digest, {
    onNone: (): CacheDependencyInput => ({ path: file, kind: "read", present: false }),
    onSome: (hash): CacheDependencyInput => ({ path: file, kind: "read", present: true, hash }),
  });

const collectDependencies = (
  seenRead: ReadonlyMap<string, Option.Option<string>>,
  seenExists: ReadonlyMap<string, boolean>,
): readonly CacheDependencyInput[] => {
  const readDeps = pipe(
    Arr.fromIterable(seenRead.entries()),
    Arr.map(([file, digest]) => readDependencyOf(file, digest)),
  );
  const existsDeps = pipe(
    Arr.fromIterable(seenExists.entries()),
    Arr.filter(([file]) => {
      const readDigest = Option.fromUndefinedOr(seenRead.get(file));
      return Option.isNone(readDigest) || Option.isNone(readDigest.value);
    }),
    Arr.map(([file, present]): CacheDependencyInput => ({ path: file, kind: "exists", present })),
  );
  return Arr.sort([...readDeps, ...existsDeps], byDependencyOrder);
};

const trackedProjectFor = (readers: SharedReaders): TrackedProject => {
  const seenExists = new Map<string, boolean>();
  const seenRead = new Map<string, Option.Option<string>>();
  return {
    project: {
      root: readers.root,
      exists: (file): boolean => {
        const found = readers.exists(file);
        seenExists.set(file, found);
        return found;
      },
      read: (file): Option.Option<string> => {
        const text = readers.read(file);
        seenRead.set(file, readers.hash(file));
        return text;
      },
      parse: (file): Option.Option<Source> => {
        seenRead.set(file, readers.hash(file));
        return readers.parse(file);
      },
    },
    dependencies: () => collectDependencies(seenRead, seenExists),
  };
};

export const projectOf = (root: string, addon: Native): Project => {
  const parsed = new Map<string, Option.Option<Source>>();
  const read = (file: string): Option.Option<string> =>
    Option.fromNullishOr(addon.readText(root, file));
  const parse = (file: string): Option.Option<Source> => {
    const source = pipe(
      read(file),
      Option.map((text) => sourceOf(sourceView(addon.parseText(text)))),
    );
    parsed.set(file, source);
    return source;
  };
  return {
    root,
    exists: (file) => addon.pathExists(root, file),
    read,
    parse: (file) => Option.getOrElse(Option.fromNullishOr(parsed.get(file)), () => parse(file)),
  };
};

export const projectTrackerOf = (root: string, addon: Native): ProjectTracker => {
  const exists = memoized((file) => addon.pathExists(root, file));
  const read = memoized((file) => Option.fromNullishOr(addon.readText(root, file)));
  const hash = memoized((file) => Option.map(read(file), (text) => addon.blake3Hex(text)));
  const parse = memoized((file) =>
    Option.map(read(file), (text) => sourceOf(sourceView(addon.parseText(text)))),
  );
  const readers: SharedReaders = { root, exists, read, hash, parse };
  return { forFile: () => trackedProjectFor(readers) };
};

export const scriptParser =
  (addon: Native) =>
  (language: ScriptLanguage, text: string): Source =>
    sourceOf(sourceView(addon.parseScript(language, text)));
