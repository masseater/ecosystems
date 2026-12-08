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

interface Answered {
  readonly item: BatchItem;
  readonly answer: Answer;
}

interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

interface ApplyContext {
  readonly api: API;
  readonly root: string;
  readonly tag: string;
}

/** @hime5 doc-migrate.decode-batch Reads a batch file. */
const decodeBatch = Schema.decodeUnknownEffect(Schema.fromJsonString(BatchSchema));

/** @hime5 doc-migrate.decode-answers Reads an answers file. */
const decodeAnswers = Schema.decodeUnknownEffect(Schema.fromJsonString(AnswersSchema));

/** @hime5 doc-migrate.encode-apply-summary Writes the summary of a run as one line of JSON. */
const encodeSummary = Schema.encodeEffect(
  Schema.fromJsonString(
    Schema.Struct({ files: Schema.Int, written: Schema.Int, skipped: Schema.Int }),
  ),
);

/** @hime5 doc-migrate.last-edit-first Orders edits from the last offset of a file to the first. */
const LAST_EDIT_FIRST = Order.flip(Order.mapInput(Order.Number, (edit: Edit) => edit.start));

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

const allAnsweredIn = Effect.fn("allAnsweredIn")(function* allAnsweredIn(directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const entries = yield* fs.readDirectory(directory);
  const names = pipe(entries, Arr.filter(Str.endsWith(ANSWERS_SUFFIX)));
  const answered = yield* Effect.forEach(names, (name) => answeredIn(directory, name), {
    concurrency: 1,
  });
  return Arr.flatten(answered);
});

const filled = (text: string | undefined): Option.Option<string> =>
  Option.fromUndefinedOr(text).pipe(Option.map(Str.trim), Option.filter(Str.isNonEmpty));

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

const isIncomplete = ({ item, answer }: Answered): boolean =>
  (item.needs.includes("doc") && Option.isNone(filled(answer.description))) ||
  (item.needs.includes("tag") && Option.isNone(filled(answer.concept)));

/** @hime5 doc-migrate.opening-line The end of a line that opens a block, a call or a list, below which a JSDoc needs no blank line. */
const OPENING_LINE = /[{([,]$/u;

/** @hime5 doc-migrate.definition-line The line a definition starts on, dropped to leave the lines above it. */
const DEFINITION_LINE = 1;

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

const editOf =
  (tag: string, source: string, definitions: readonly Definition[]) =>
  (answered: Answered): Option.Option<Edit> => {
    if (isIncomplete(answered)) {
      return Option.none();
    }
    return matchOf(definitions)(answered.item).pipe(Option.map(editAt(tag, source, answered)));
  };

const applied = (source: string, edits: readonly Edit[]): string =>
  Arr.reduce(
    Arr.sort(edits, LAST_EDIT_FIRST),
    source,
    (text, edit) => `${Str.takeLeft(edit.start)(text)}${edit.text}${Str.slice(edit.end)(text)}`,
  );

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

/** @internal */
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
