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

export interface BatchPlan {
  readonly root: string;
  readonly out: string;
  readonly size: number;
}

type Reported = readonly [Definition, readonly Need[]];

interface FileItems {
  readonly items: readonly BatchItem[];
  readonly unplaced: number;
}

/** @hime5 doc-migrate.batch-digits The digits of the number in the name of a batch file. */
const BATCH_DIGITS = 4;

/** @hime5 doc-migrate.read-concurrency How many files are read at once. */
const READ_CONCURRENCY = 8;

/** @hime5 doc-migrate.root-package The package name given to a file that no package.json holds. */
const ROOT_PACKAGE = "root";

/** @hime5 doc-migrate.encode-batch Writes a batch as the JSON that a model reads. */
const encodeBatch = Schema.encodeEffect(Schema.fromJsonString(BatchSchema));

/** @hime5 doc-migrate.encode-extract-summary Writes the summary of an extraction as one line of JSON. */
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

/** @hime5 doc-migrate.by-start Orders reported definitions by where they start in their file. */
const BY_START = Order.mapInput(Order.Number, ([definition]: Reported) => definition.start);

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

const batchFileName = (index: number): string => {
  const number = String(Num.increment(index));
  return `batch-${Str.padStart(BATCH_DIGITS, "0")(number)}.json`;
};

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

const countOf = (items: readonly BatchItem[], need: Need): number =>
  pipe(
    items,
    Arr.filter(({ needs }) => needs.includes(need)),
  ).length;

/** @internal */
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
