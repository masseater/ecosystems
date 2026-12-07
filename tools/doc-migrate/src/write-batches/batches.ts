import { CONCEPT_TAG } from "@r_masseater/hime5";
import type { API } from "@r_masseater/repo-kit/compiler";
import { typeScriptCompiler } from "@r_masseater/repo-kit/project";
import {
  Array as Arr,
  Console,
  Effect,
  FileSystem,
  Number as Num,
  Option,
  Order,
  Path,
  Record as Rec,
  Schema,
  String as Str,
  pipe,
} from "effect";

import { BatchSchema } from "#/batch.ts";
import type { BatchItem } from "#/batch.ts";
import { targetsIn } from "#/find-targets/index.ts";
import type { Need, Target } from "#/find-targets/index.ts";
import { definitionAt, definitionsIn } from "#/read-definitions/index.ts";
import type { Definition } from "#/read-definitions/index.ts";

import { batchesOf } from "./split.ts";

/** Where batch files go and how many definitions each one holds at most. */
export interface BatchPlan {
  readonly root: string;
  readonly out: string;
  readonly size: number;
}

/** A definition and the checks that report it. */
type Reported = readonly [Definition, readonly Need[]];

/** The batch items of one file and the count of targets that matched no definition. */
interface FileItems {
  readonly items: readonly BatchItem[];
  readonly unplaced: number;
}

/**
 * The digits of the number in the name of a batch file.
 * @hime5 doc-migrate.batch-digits
 */
const BATCH_DIGITS = 4;

/**
 * How many files are read at once.
 * @hime5 doc-migrate.read-concurrency
 */
const READ_CONCURRENCY = 8;

/**
 * The package name given to a file that no package.json holds.
 * @hime5 doc-migrate.root-package
 */
const ROOT_PACKAGE = "root";

/**
 * Writes a batch as the JSON that a model reads.
 * @hime5 doc-migrate.encode-batch
 */
const encodeBatch = Schema.encodeEffect(Schema.fromJsonString(BatchSchema));

/**
 * Writes the summary of an extraction as one line of JSON.
 * @hime5 doc-migrate.encode-extract-summary
 */
const encodeSummary = Schema.encodeEffect(
  Schema.fromJsonString(
    Schema.Struct({
      items: Schema.Int,
      doc: Schema.Int,
      tag: Schema.Int,
      unplaced: Schema.Int,
      batches: Schema.Int,
    }),
  ),
);

/**
 * Orders reported definitions by where they start in their file.
 * @hime5 doc-migrate.by-start
 */
const BY_START = Order.mapInput(Order.Number, ([definition]: Reported) => definition.start);

/** Finds the directory of the package that holds a file, from the nearest package.json above it. */
const packageOf = Effect.fn("packageOf")(function* packageOf(root: string, file: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directories = Arr.unfold(path.dirname(path.join(root, file)), (directory) =>
    Option.liftPredicate(directory, Str.startsWith(root)).pipe(
      Option.map((current) => [current, path.dirname(current)] as const),
    ),
  );
  const manifests = yield* Effect.filter(
    directories,
    (directory) => fs.exists(path.join(directory, "package.json")),
    { concurrency: 1 },
  );
  return Arr.head(manifests).pipe(
    Option.map((directory) => path.relative(root, directory)),
    Option.filter(Str.isNonEmpty),
    Option.getOrElse(() => ROOT_PACKAGE),
  );
});

/** Turns a reported definition into a batch item. */
const itemOf =
  (file: string, pkg: string) =>
  ([definition, needs]: Reported): BatchItem => ({
    key: `${file}:${definition.line}:${definition.name}`,
    file,
    package: pkg,
    line: definition.line,
    kind: definition.kind,
    name: definition.name,
    needs,
    code: definition.code,
    ...Option.match(definition.doc, {
      onNone: () => ({}),
      onSome: ({ text }) => ({ existingDoc: text }),
    }),
  });

/** Merges the targets that land on the same definition. */
const reportedOf = (placed: readonly (readonly [Definition, Need])[]): readonly Reported[] => {
  const groups = Rec.values(Arr.groupBy(placed, ([definition]) => String(definition.start)));
  const merged = pipe(
    groups,
    Arr.map((group): Reported => {
      const needs = pipe(
        group,
        Arr.map(([, need]) => need),
      );
      const [definition] = Arr.headNonEmpty(group);
      return [definition, Arr.dedupe(needs)];
    }),
  );
  return Arr.sort(merged, BY_START);
};

/** Reads one file and turns the targets reported in it into batch items, one per definition. */
const itemsIn = Effect.fn("itemsIn")(function* itemsIn(
  { api, root }: Readonly<{ api: API; root: string }>,
  file: string,
  targets: readonly Target[],
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const source = yield* fs.readFileString(path.join(root, file));
  const at = definitionAt(definitionsIn(api)(file, source));
  const pkg = yield* packageOf(root, file);
  const placed = pipe(
    targets,
    Arr.map((target) =>
      at(target.line).pipe(Option.map((definition) => [definition, target.need] as const)),
    ),
    Arr.getSomes,
  );
  const items = pipe(reportedOf(placed), Arr.map(itemOf(file, pkg)));
  return { items, unplaced: targets.length - placed.length } satisfies FileItems;
});

/** Names the file of a batch by its place, counted from one. */
const batchFileName = (index: number): string => {
  const number = String(Num.increment(index));
  return `batch-${Str.padStart(BATCH_DIGITS, "0")(number)}.json`;
};

/** Writes the batches as numbered files. */
const writeAll = Effect.fn("writeAll")(function* writeAll(
  out: string,
  batches: readonly (readonly BatchItem[])[],
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.makeDirectory(out, { recursive: true });
  yield* Effect.forEach(
    batches,
    (batch, index) =>
      encodeBatch({ tag: CONCEPT_TAG, items: batch }).pipe(
        Effect.flatMap((text) =>
          fs.writeFileString(path.join(out, batchFileName(index)), `${text}\n`),
        ),
      ),
    { concurrency: 1, discard: true },
  );
});

/** Counts the items that need the given fix. */
const countOf = (items: readonly BatchItem[], need: Need): number =>
  pipe(
    items,
    Arr.filter(({ needs }) => needs.includes(need)),
  ).length;

/**
 * Lists every reported definition of a repository and writes them as batch files for a model to describe.
 * @internal
 */
export const writeBatches = Effect.fn("writeBatches")(function* writeBatches({
  root,
  out,
  size,
}: BatchPlan) {
  const compiler = yield* typeScriptCompiler;
  const targets = yield* targetsIn(root);
  const byFile = Arr.groupBy(targets, ({ file }) => file);
  const read = yield* Effect.forEach(
    Rec.toEntries(byFile),
    ([file, found]) => itemsIn({ api: compiler.api, root }, file, found),
    { concurrency: READ_CONCURRENCY },
  );
  const items = Arr.flatten(
    pipe(
      read,
      Arr.map((file) => file.items),
    ),
  );
  const batches = batchesOf(items, size);
  yield* writeAll(out, batches);
  const unplaced = Num.sumAll(
    pipe(
      read,
      Arr.map((file) => file.unplaced),
    ),
  );
  const summary = yield* encodeSummary({
    items: items.length,
    doc: countOf(items, "doc"),
    tag: countOf(items, "tag"),
    unplaced,
    batches: batches.length,
  });
  yield* Console.log(summary);
});
