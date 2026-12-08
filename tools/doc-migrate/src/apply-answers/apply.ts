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

import { ANSWERS_SUFFIX, AnswersSchema, BATCH_SUFFIX, BatchSchema } from "#/batch.ts";
import type { Answer, BatchItem } from "#/batch.ts";
import { definitionsIn } from "#/read-definitions/index.ts";
import type { Definition } from "#/read-definitions/index.ts";

import { renderDoc } from "./render.ts";

/** A batch item together with what a model wrote for it. */
interface Answered {
  readonly item: BatchItem;
  readonly answer: Answer;
}

/** A replacement of the text between two offsets of a file. */
interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** The repository, the compiler that parses its files and the tag that names a concept. */
interface ApplyContext {
  readonly api: API;
  readonly root: string;
  readonly tag: string;
}

/**
 * Reads a batch file.
 * @hime5 doc-migrate.decode-batch
 */
const decodeBatch = Schema.decodeUnknownEffect(Schema.fromJsonString(BatchSchema));

/**
 * Reads an answers file.
 * @hime5 doc-migrate.decode-answers
 */
const decodeAnswers = Schema.decodeUnknownEffect(Schema.fromJsonString(AnswersSchema));

/**
 * Writes the summary of a run as one line of JSON.
 * @hime5 doc-migrate.encode-apply-summary
 */
const encodeSummary = Schema.encodeEffect(
  Schema.fromJsonString(
    Schema.Struct({ files: Schema.Int, written: Schema.Int, skipped: Schema.Int }),
  ),
);

/**
 * Orders edits from the last offset of a file to the first.
 * @hime5 doc-migrate.last-edit-first
 */
const LAST_EDIT_FIRST = Order.flip(Order.mapInput(Order.Number, (edit: Edit) => edit.start));

/** Reads one answers file and pairs each answer with the batch item it answers. */
const answeredIn = Effect.fn("answeredIn")(function* answeredIn(directory: string, name: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const batchName = `${Str.replace(ANSWERS_SUFFIX, "")(name)}${BATCH_SUFFIX}`;
  const batch = yield* fs
    .readFileString(path.join(directory, batchName))
    .pipe(Effect.flatMap(decodeBatch));
  const answers = yield* fs
    .readFileString(path.join(directory, name))
    .pipe(Effect.flatMap(decodeAnswers));
  const byKey = new Map(
    pipe(
      answers.items,
      Arr.map((answer) => [answer.key, answer] as const),
    ),
  );
  return pipe(
    batch.items,
    Arr.map((item) =>
      Option.fromUndefinedOr(byKey.get(item.key)).pipe(
        Option.map((answer): Answered => ({ item, answer })),
      ),
    ),
    Arr.getSomes,
  );
});

/** Reads every answers file of a directory. */
const allAnsweredIn = Effect.fn("allAnsweredIn")(function* allAnsweredIn(directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const entries = yield* fs.readDirectory(directory);
  const names = pipe(entries, Arr.filter(Str.endsWith(ANSWERS_SUFFIX)));
  const answered = yield* Effect.forEach(names, (name) => answeredIn(directory, name), {
    concurrency: 1,
  });
  return Arr.flatten(answered);
});

/** Reads a non-empty field of an answer. */
const filled = (text: string | undefined): Option.Option<string> =>
  Option.fromUndefinedOr(text).pipe(Option.map(Str.trim), Option.filter(Str.isNonEmpty));

/** Finds the definition that an item names in the file as it is now: same name and kind, nearest line. */
const matchOf =
  (definitions: readonly Definition[]) =>
  ({ name, kind, line }: BatchItem): Option.Option<Definition> => {
    const nearest = Order.mapInput(Order.Number, (definition: Definition) =>
      Math.abs(definition.line - line),
    );
    const candidates = pipe(
      definitions,
      Arr.filter((definition) => definition.name === name && definition.kind === kind),
    );
    return Arr.head(Arr.sort(candidates, nearest));
  };

/** Tells whether an answer leaves out something its item needs. */
const isIncomplete = ({ item, answer }: Answered): boolean =>
  (item.needs.includes("doc") && Option.isNone(filled(answer.description))) ||
  (item.needs.includes("tag") && Option.isNone(filled(answer.concept)));

/**
 * The end of a line that opens a block, a call or a list, below which a JSDoc needs no blank line.
 * @hime5 doc-migrate.opening-line
 */
const OPENING_LINE = /[{([,]$/u;

/**
 * The line a definition starts on, dropped to leave the lines above it.
 * @hime5 doc-migrate.definition-line
 */
const DEFINITION_LINE = 1;

/** Separates a new JSDoc from the code above it with a blank line, unless a blank line or an opening is there already. */
const spacingBefore = (source: string, lineStart: number): string => {
  const above = pipe(
    Str.split(Str.takeLeft(lineStart)(source), "\n"),
    Arr.dropRight(DEFINITION_LINE),
    Arr.last,
    Option.map(Str.trim),
    Option.getOrElse(() => ""),
  );
  if (Str.isEmpty(above) || OPENING_LINE.test(above)) {
    return "";
  }
  return "\n";
};

/** Writes the JSDoc of one definition over its old one, or above it when it had none. */
const editAt =
  (tag: string, source: string, { answer }: Answered) =>
  (definition: Definition): Edit => {
    const text = renderDoc({
      indent: definition.indent,
      description: filled(answer.description),
      existing: definition.doc.pipe(Option.map(({ text: doc }) => doc)),
      tag,
      concept: filled(answer.concept),
    });
    return Option.match(definition.doc, {
      onNone: () => {
        const lineStart = definition.start - definition.indent.length;
        return {
          start: lineStart,
          end: lineStart,
          text: `${spacingBefore(source, lineStart)}${definition.indent}${text}\n`,
        };
      },
      onSome: (doc) => ({ start: doc.start, end: doc.end, text }),
    });
  };

/** Turns one answer into the edit of its definition, when it is complete and its definition is found. */
const editOf =
  (tag: string, source: string, definitions: readonly Definition[]) =>
  (answered: Answered): Option.Option<Edit> => {
    if (isIncomplete(answered)) {
      return Option.none();
    }
    return matchOf(definitions)(answered.item).pipe(Option.map(editAt(tag, source, answered)));
  };

/** Applies the edits to a text, from the last one to the first so that earlier offsets stay valid. */
const applied = (source: string, edits: readonly Edit[]): string =>
  Arr.reduce(
    Arr.sort(edits, LAST_EDIT_FIRST),
    source,
    (text, edit) => `${Str.takeLeft(edit.start)(text)}${edit.text}${Str.slice(edit.end)(text)}`,
  );

/** Writes the answers of one file into it as JSDoc, and names the items it could not write. */
const applyFile = Effect.fn("applyFile")(function* applyFile(
  { api, root, tag }: ApplyContext,
  file: string,
  answered: readonly Answered[],
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const target = path.join(root, file);
  const source = yield* fs.readFileString(target);
  const edit = editOf(tag, source, definitionsIn(api)(file, source));
  const results = pipe(
    answered,
    Arr.map((entry) => [entry.item.key, edit(entry)] as const),
  );
  const edits = Arr.getSomes(
    pipe(
      results,
      Arr.map(([, found]) => found),
    ),
  );
  yield* fs.writeFileString(target, applied(source, edits));
  return {
    written: edits.length,
    skipped: pipe(
      results,
      Arr.filter(([, found]) => Option.isNone(found)),
      Arr.map(([key]) => key),
    ),
  };
});

/** Writes the keys of the skipped items next to the answers and prints the summary. */
const reportApplied = Effect.fn("reportApplied")(function* reportApplied(
  directory: string,
  results: readonly Readonly<{ written: number; skipped: readonly string[] }>[],
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const skipped = pipe(
    results,
    Arr.flatMap(({ skipped: keys }) => keys),
  );
  yield* fs.writeFileString(
    path.join(directory, "skipped.txt"),
    Arr.join(Arr.append(skipped, ""), "\n"),
  );
  const written = Num.sumAll(
    pipe(
      results,
      Arr.map((result) => result.written),
    ),
  );
  const summary = yield* encodeSummary({ files: results.length, written, skipped: skipped.length });
  yield* Console.log(summary);
});

/**
 * Writes every answers file of a directory back into the repository as JSDoc.
 * @internal
 */
export const applyAnswers = Effect.fn("applyAnswers")(function* applyAnswers(
  root: string,
  directory: string,
  tag: string,
) {
  const compiler = yield* typeScriptCompiler;
  const context: ApplyContext = { api: compiler.api, root, tag };
  const answered = yield* allAnsweredIn(directory);
  const byFile = Arr.groupBy(answered, ({ item }) => item.file);
  const results = yield* Effect.forEach(
    Rec.toEntries(byFile),
    ([file, found]) => applyFile(context, file, found),
    { concurrency: 1 },
  );
  yield* reportApplied(directory, results);
});
