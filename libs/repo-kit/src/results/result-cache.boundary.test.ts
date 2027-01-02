import { layer } from "@effect/vitest";
import { Array as Arr, Effect, Option, Ref, Schema, String as Str, pipe } from "effect";
import type { Scope } from "effect";
import { expect } from "vite-plus/test";

import { RepositoryFiles } from "#/repository-files.ts";
import { FixtureFiles, fixtureLayer, gitRepositoryWith } from "#/repository-fixtures.ts";

import { recordedInputs } from "./recorded-files.ts";
import { cachedResults } from "./result-cache.ts";
import type { Computed } from "./result-cache.ts";

/** @hime5 repo-kit.test.result-cache.tool */
const TOOL = "toy";

/** @hime5 repo-kit.test.result-cache.salt */
const SALT = "first";

/** @hime5 repo-kit.test.result-cache.list-file */
const LIST_FILE = "list.txt";

/** @hime5 repo-kit.test.result-cache.line */
const LINE = "\n";

/** @hime5 repo-kit.test.result-cache.missing-part */
const MISSING_PART = "-";

/** @hime5 repo-kit.test.result-cache.set-unit */
const SET_UNIT = "set";

/** @hime5 repo-kit.test.result-cache.history-unit */
const HISTORY_UNIT = "history";

/** @hime5 repo-kit.test.result-cache.units */
const UNITS = ["units/a", "units/b", "units/c", SET_UNIT, HISTORY_UNIT] as const;

/** @hime5 repo-kit.test.result-cache.settle-time */
const SETTLE_TIME = "20 millis";

/** @hime5 repo-kit.test.result-cache.lockfile */
const LOCKFILE = "pnpm-lock.yaml";

/** @hime5 repo-kit.test.result-cache.installed-lockfile */
const INSTALLED_LOCKFILE = "node_modules/.pnpm/lock.yaml";

/** @hime5 repo-kit.test.result-cache.fixture */
const FIXTURE: Readonly<Record<string, string>> = {
  [LOCKFILE]: "lockfileVersion: '9.0'\n",
  [INSTALLED_LOCKFILE]: "lockfileVersion: '9.0'\n",
  "shared.txt": "shared\n",
  "units/a/list.txt": "shared.txt\nunits/a/own.txt\n",
  "units/a/own.txt": "a\n",
  "units/b/list.txt": "shared.txt\nunits/b/own.txt\n",
  "units/b/own.txt": "b\n",
  "units/c/list.txt": "units/c/own.txt\nunits/c/optional.txt\n",
  "units/c/own.txt": "c\n",
};

/** @hime5 repo-kit.test.result-cache.toy-run */
interface ToyRun {
  readonly results: readonly string[];
  readonly computed: readonly string[];
}

const partOf = (root: string): ((name: string) => Effect.Effect<string, never, RepositoryFiles>) =>
  Effect.fn(function* part(name: string): Effect.fn.Return<string, never, RepositoryFiles> {
    const files = yield* RepositoryFiles;
    const path = files.join(root, name);
    const found = yield* files.exists(path);
    if (!found) {
      return MISSING_PART;
    }
    const text = yield* files.readFile(path);
    return Option.getOrElse(text, () => MISSING_PART);
  });

const listedUnit = Effect.fn(function* listedUnit(
  root: string,
  unit: string,
): Effect.fn.Return<string, never, RepositoryFiles> {
  const files = yield* RepositoryFiles;
  const directory = files.join(root, unit);
  const list = yield* files.readFile(files.join(directory, LIST_FILE));
  const names = pipe(
    Option.getOrElse(list, () => ""),
    Str.split(LINE),
    Arr.filter(Str.isNonEmpty),
  );
  const parts = yield* Effect.forEach(names, partOf(root), { concurrency: 1 });
  const entries = yield* files.readDirectory(directory);
  return pipe([...parts, ...Arr.sort(entries, Str.Order)], Arr.join(LINE));
});

const toyResult = (
  root: string,
): ((unit: string) => Effect.Effect<string, never, RepositoryFiles>) =>
  Effect.fn(function* toy(unit: string): Effect.fn.Return<string, never, RepositoryFiles> {
    const files = yield* RepositoryFiles;
    if (unit === SET_UNIT) {
      const listed = yield* files.listedFiles(root);
      return pipe(listed, Arr.join(LINE));
    }
    if (unit === HISTORY_UNIT) {
      const history = yield* files.gitOutput(root, ["status", "--short"]);
      return Option.getOrElse(history, () => "");
    }
    return yield* listedUnit(root, unit);
  });

const computedToy =
  (root: string) =>
  (unit: string): Effect.Effect<readonly [string, Computed<string>], never, RepositoryFiles> =>
    recordedInputs(toyResult(root)(unit)).pipe(
      Effect.map(
        (recorded) => [unit, { result: recorded.value, inputs: recorded.inputs }] as const,
      ),
    );

const computedToys = (
  root: string,
  missing: readonly string[],
): Effect.Effect<ReadonlyMap<string, Computed<string>>, never, RepositoryFiles> =>
  Effect.forEach(missing, computedToy(root), { concurrency: 1 }).pipe(
    Effect.map((pairs) => new Map(pairs)),
  );

const cachedRun = Effect.fn(function* cachedRun(
  root: string,
  salt: string,
): Effect.fn.Return<ToyRun, never, RepositoryFiles> {
  const computed = yield* Ref.make<readonly string[]>([]);
  const results = yield* cachedResults({ root, tool: TOOL, salt: [salt], codec: Schema.String })(
    UNITS,
    (missing) => Ref.set(computed, missing).pipe(Effect.andThen(computedToys(root, missing))),
  );
  const units = yield* Ref.get(computed);
  return { results, computed: Arr.sort(units, Str.Order) };
});

const fullRun = (root: string): Effect.Effect<readonly string[], never, RepositoryFiles> =>
  Effect.forEach(UNITS, toyResult(root), { concurrency: 1 });

/** @hime5 repo-kit.test.result-cache.settled */
const settled = Effect.sleep(SETTLE_TIME);

const rewritten = (
  name: string,
  text: string,
): ((root: string) => Effect.Effect<void, never, FixtureFiles | RepositoryFiles>) =>
  Effect.fn(function* rewrite(
    root: string,
  ): Effect.fn.Return<void, never, FixtureFiles | RepositoryFiles> {
    const fixtures = yield* FixtureFiles;
    const files = yield* RepositoryFiles;
    yield* fixtures.writeFile(files.join(root, name), text);
  });

const removed = (name: string): ((root: string) => Effect.Effect<void, never, RepositoryFiles>) =>
  Effect.fn(function* remove(root: string): Effect.fn.Return<void, never, RepositoryFiles> {
    const files = yield* RepositoryFiles;
    yield* files.removeFile(files.join(root, name));
  });

const unchanged = (): Effect.Effect<void> => Effect.void;

/** @hime5 repo-kit.test.result-cache.compared-run */
interface ComparedRun {
  readonly incremental: readonly string[];
  readonly full: readonly string[];
  readonly computed: readonly string[];
}

const runAfter = Effect.fn(function* runAfter(
  change: (root: string) => Effect.Effect<void, never, FixtureFiles | RepositoryFiles>,
  salt: string,
): Effect.fn.Return<ComparedRun, never, FixtureFiles | RepositoryFiles | Scope.Scope> {
  const root = yield* gitRepositoryWith(FIXTURE);
  yield* settled;
  yield* cachedRun(root, SALT);
  yield* change(root);
  yield* settled;
  const incremental = yield* cachedRun(root, salt);
  const full = yield* fullRun(root);
  return { incremental: incremental.results, full, computed: incremental.computed };
});

const EVERYTHING = Arr.sort(UNITS, Str.Order);

/** @hime5 repo-kit.test.result-cache.change-case */
interface ChangeCase {
  readonly name: string;
  readonly change: (root: string) => Effect.Effect<void, never, FixtureFiles | RepositoryFiles>;
  readonly salt: string;
  readonly computed: readonly string[];
}

/** @hime5 repo-kit.test.result-cache.cases */
const CASES: readonly ChangeCase[] = [
  {
    name: "computes only the opaque unit again when nothing changed",
    change: unchanged,
    salt: SALT,
    computed: [HISTORY_UNIT],
  },
  {
    name: "computes again only the unit that read an edited file",
    change: rewritten("units/a/own.txt", "edited\n"),
    salt: SALT,
    computed: [HISTORY_UNIT, "units/a"],
  },
  {
    name: "computes again every unit that read an edited shared file",
    change: rewritten("shared.txt", "edited\n"),
    salt: SALT,
    computed: [HISTORY_UNIT, "units/a", "units/b"],
  },
  {
    name: "computes again the units that probed or listed an added file",
    change: rewritten("units/c/optional.txt", "new\n"),
    salt: SALT,
    computed: [HISTORY_UNIT, SET_UNIT, "units/c"],
  },
  {
    name: "computes again the unit that read a removed file",
    change: removed("units/b/own.txt"),
    salt: SALT,
    computed: [HISTORY_UNIT, "units/b"],
  },
  {
    name: "computes again the unit whose own definition changed",
    change: rewritten("units/c/list.txt", "shared.txt\n"),
    salt: SALT,
    computed: [HISTORY_UNIT, "units/c"],
  },
  {
    name: "computes every unit again after the lockfile changed",
    change: rewritten(LOCKFILE, "lockfileVersion: '9.1'\n"),
    salt: SALT,
    computed: EVERYTHING,
  },
  {
    name: "computes every unit again after an install changed the installed packages",
    change: rewritten(INSTALLED_LOCKFILE, "lockfileVersion: '9.1'\n"),
    salt: SALT,
    computed: EVERYTHING,
  },
  {
    name: "computes every unit again after the implementation changed",
    change: unchanged,
    salt: "second",
    computed: EVERYTHING,
  },
  {
    name: "computes every unit each time when the repository has no lockfile",
    change: removed(LOCKFILE),
    salt: SALT,
    computed: EVERYTHING,
  },
];

const checkedCase = Effect.fn(function* checkedCase(
  each: ChangeCase,
): Effect.fn.Return<void, never, FixtureFiles | RepositoryFiles | Scope.Scope> {
  const run = yield* runAfter(each.change, each.salt);

  expect(run.incremental).toStrictEqual(run.full);
  expect(run.computed).toStrictEqual(each.computed);
});

layer(fixtureLayer, { excludeTestServices: true })("cached results", (it) => {
  for (const each of CASES) {
    it.effect(each.name, () => checkedCase(each));
  }
});
