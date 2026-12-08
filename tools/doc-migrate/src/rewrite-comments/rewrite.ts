import { getLeadingCommentRanges } from "@r_masseater/repo-kit/compiler";
import type { API, Node } from "@r_masseater/repo-kit/compiler";
import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
import { descendantsOf } from "@r_masseater/repo-kit/syntax";
import { Array as Arr, Console, Effect, Option, Order, String as Str, pipe } from "effect";

import { rewrittenDoc } from "./tag-doc.ts";

/** @hime5 doc-migrate.script-file The files whose JSDoc the rewrite reads. */
const SCRIPT_FILE = /\.(?:[cm]?ts|tsx|[cm]?js)$/u;

/** @hime5 doc-migrate.left-alone Directories copied from elsewhere or generated, which the comment check skips and the rewrite leaves alone. */
const LEFT_ALONE = /(?:^|\/)(?:upstream|fixtures|generated|node_modules)\//u;

/** @hime5 doc-migrate.doc-opening The opening of a JSDoc block. */
const DOC_OPENING = "/**";

/** @hime5 doc-migrate.file-start The offset of the start of a file. */
const FILE_START = 0;

/** @hime5 doc-migrate.line-break The end of a line, removed with a deleted block that stands alone on its line. */
const LINE_BREAK = "\n";

/** @hime5 doc-migrate.empty-doc The shortest text that is a JSDoc block rather than an empty comment, written as its opening and closing. */
const EMPTY_DOC = "/***/";

interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

const lineStartOf = (source: string, start: number): number =>
  pipe(
    source,
    Str.slice(FILE_START, start),
    Str.lastIndexOf(LINE_BREAK),
    Option.match({ onNone: () => FILE_START, onSome: (index) => index + LINE_BREAK.length }),
  );

const wholeLine = (source: string, [start, end]: readonly [number, number]): Edit => {
  const lineStart = lineStartOf(source, start);
  const alone =
    Str.isEmpty(Str.trim(Str.slice(lineStart, start)(source))) &&
    Str.slice(end, end + LINE_BREAK.length)(source) === LINE_BREAK;
  return Option.match(Option.liftPredicate(alone, Boolean), {
    onNone: () => ({ start, end, text: "" }),
    onSome: () => ({ start: lineStart, end: end + LINE_BREAK.length, text: "" }),
  });
};

const isDoc =
  (source: string) =>
  ([pos, end]: readonly [number, number]): boolean => {
    const text = Str.slice(pos, end)(source);
    return Str.startsWith(DOC_OPENING)(text) && text.length > EMPTY_DOC.length;
  };

const docRangesOf =
  (source: string) =>
  (node: Node): readonly (readonly [number, number])[] =>
    pipe(
      getLeadingCommentRanges(source, node.pos) ?? [],
      Arr.fromIterable,
      Arr.map(({ pos, end }) => [pos, end] as const),
      Arr.filter(isDoc(source)),
    );

const editOf =
  (source: string, tag: string) =>
  (range: readonly [number, number]): Edit => {
    const [start, end] = range;
    return Option.match(rewrittenDoc(tag)(Str.slice(start, end)(source)), {
      onNone: () => wholeLine(source, range),
      onSome: (text) => ({ start, end, text }),
    });
  };

const LAST_FIRST = Order.flip(Order.mapInput(Order.Number, ({ start }: Edit) => start));

const applied = (text: string, edit: Edit): string =>
  `${Str.slice(FILE_START, edit.start)(text)}${edit.text}${Str.slice(edit.end)(text)}`;

/** @internal */
export const rewrittenSource =
  (api: API, tag: string) =>
  (file: string, source: string): string => {
    const retained = api.createSourceFile(file, source);
    const ranges = pipe(
      descendantsOf(retained.sourceFile),
      Arr.flatMap(docRangesOf(source)),
      Arr.dedupeWith(([first], [second]) => first === second),
    );
    retained.dispose();
    const edits = pipe(ranges, Arr.map(editOf(source, tag)), Arr.sortBy(LAST_FIRST));
    return Arr.reduce(edits, source, applied);
  };

const rewriteFile = Effect.fn("rewriteFile")(function* rewriteFile(
  api: API,
  tag: string,
  file: string,
) {
  const files = yield* RepositoryFiles;
  const text = yield* files.readFile(file);
  const source = Option.getOrElse(text, () => "");
  const rewritten = rewrittenSource(api, tag)(file, source);
  if (rewritten === source) {
    return false;
  }
  yield* files.writeFile(file, rewritten);
  return true;
});

/** @internal */
export const rewriteComments = Effect.fn("rewriteComments")(function* rewriteComments(
  api: API,
  root: string,
  tag: string,
) {
  const files = yield* RepositoryFiles;
  const listed = yield* files.listedFiles(root);
  const scripts = pipe(
    listed,
    Arr.filter((file) => SCRIPT_FILE.test(file) && !LEFT_ALONE.test(file)),
  );
  const changed = yield* Effect.forEach(
    scripts,
    (relative) => rewriteFile(api, tag, files.join(root, relative)),
    { concurrency: 1 },
  );
  const count = pipe(changed, Arr.filter(Boolean), Arr.length);
  yield* Console.log(`rewrote the JSDoc of ${String(count)} of ${String(scripts.length)} files`);
});
