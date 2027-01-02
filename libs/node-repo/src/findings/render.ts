import {
  Array as Arr,
  Effect,
  FileSystem,
  Number as Num,
  Option,
  Order,
  Path,
  Predicate,
  String as Str,
  pipe,
} from "effect";

import { placeOf } from "./finding.ts";
import type { Finding } from "./finding.ts";

/** @hime5 node-repo.findings.render.first-column */
const FIRST_COLUMN = 1;

/** @hime5 node-repo.findings.render.first-line */
const FIRST_LINE = 1;

/** @hime5 node-repo.findings.render.min-underline */
const MIN_UNDERLINE = 1;

/** @hime5 node-repo.findings.render.minimum-number-width */
const MINIMUM_NUMBER_WIDTH = 2;

/** @hime5 node-repo.findings.render.gutter-padding */
const GUTTER_PADDING = 2;

/** @hime5 node-repo.findings.render.no-line */
const NO_LINE = 0;

/** @hime5 node-repo.findings.render.no-length */
const NO_LENGTH = 0;

/** @hime5 node-repo.findings.render.no-excerpt */
const NO_EXCERPT = "";

const byPlaceAndWords: Order.Order<Finding> = Order.combineAll([
  Order.mapInput(Order.String, ({ file }: Finding) => file),
  Order.mapInput(Order.Number, ({ line }: Finding) => line ?? NO_LINE),
  Order.mapInput(Order.Number, ({ column }: Finding) => column ?? NO_LINE),
  Order.mapInput(Order.String, ({ rule }: Finding) => rule),
  Order.mapInput(Order.String, ({ message }: Finding) => message),
  Order.mapInput(Order.Number, ({ length }: Finding) => length ?? NO_LENGTH),
  Order.mapInput(Order.String, ({ excerpt }: Finding) => excerpt ?? NO_EXCERPT),
]);

const saysTheSame = (left: Finding, right: Finding): boolean =>
  left.rule === right.rule && left.message === right.message && placeOf(left) === placeOf(right);

/** @hime5 node-repo.findings.render.excerpt-line */
interface ExcerptLine {
  readonly line: number;
  readonly text: string;
}

/** @hime5 node-repo.findings.render.page */
interface Page {
  readonly sources: ReadonlyMap<string, readonly string[]>;
  readonly gutter: number;
  readonly widthOf: (text: string) => number;
}

const underlineOf = (finding: Finding, text: string, widthOf: Page["widthOf"]): string => {
  const start = (finding.column ?? FIRST_COLUMN) - FIRST_COLUMN;
  const before = widthOf(Str.slice(NO_LINE, start)(text));
  const rest = Str.slice(start)(text);
  const span = pipe(
    Option.fromUndefinedOr(finding.length),
    Option.map((length) => widthOf(Str.slice(NO_LINE, length)(rest))),
    Option.getOrElse(() => widthOf(rest)),
    Num.max(MIN_UNDERLINE),
  );
  return `${Str.repeat(before)(" ")}${Str.repeat(span)("─")}`;
};

const shownLine = (finding: Finding, sources: Page["sources"]): Option.Option<ExcerptLine> =>
  pipe(
    Option.fromUndefinedOr(finding.line),
    Option.flatMap((line) =>
      pipe(
        Option.fromUndefinedOr(finding.excerpt),
        Option.orElse(() => Arr.get(sources.get(finding.file) ?? [], line - FIRST_LINE)),
        Option.map((text): ExcerptLine => ({ line, text: Str.trimEnd(text) })),
      ),
    ),
  );

const excerptOf = (finding: Finding, { sources, gutter, widthOf }: Page): readonly string[] =>
  pipe(
    shownLine(finding, sources),
    Option.match({
      onNone: () => [],
      onSome: (shown) => [
        ` ${Str.padStart(gutter - GUTTER_PADDING, " ")(String(shown.line))} │ ${shown.text}`,
        `${Str.repeat(gutter)(" ")}· ${underlineOf(finding, shown.text, widthOf)}`,
      ],
    }),
  );

const blockOf =
  (page: Page) =>
  (finding: Finding): string =>
    pipe(
      [
        `  × ${finding.rule}: ${finding.message}`,
        `${Str.repeat(page.gutter)(" ")}╭─[${placeOf(finding)}]`,
        ...excerptOf(finding, page),
        `${Str.repeat(page.gutter)(" ")}╰────`,
      ],
      Arr.join("\n"),
    );

const gutterOf = (findings: readonly Finding[]): number =>
  pipe(
    findings,
    Arr.map(({ line }) => String(line ?? NO_LINE).length),
    Arr.append(MINIMUM_NUMBER_WIDTH),
    Arr.max(Num.Order),
    Num.sum(GUTTER_PADDING),
  );

const readSources = Effect.fn(function* readSources(
  root: string,
  findings: readonly Finding[],
): Effect.fn.Return<Page["sources"], never, FileSystem.FileSystem | Path.Path> {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const files = pipe(
    findings,
    Arr.filter(({ line, excerpt }) => Predicate.isNumber(line) && Predicate.isUndefined(excerpt)),
    Arr.map(({ file }) => file),
    Arr.dedupe,
  );
  const pairs = yield* Effect.forEach(
    files,
    (file) =>
      fs.readFileString(path.resolve(root, file)).pipe(
        Effect.map((text) => Option.some([file, Str.split(text, "\n")] as const)),
        Effect.tapError(({ message }) => Effect.logDebug(message)),
        Effect.orElseSucceed(() => Option.none<readonly [string, readonly string[]]>()),
      ),
    { concurrency: "unbounded" },
  );
  return new Map(Arr.getSomes(pairs));
});

/** @internal */
export const distinctInOrder = (findings: readonly Finding[]): readonly Finding[] =>
  Arr.dedupeAdjacentWith(Arr.sort(findings, byPlaceAndWords), saysTheSame);

/** @internal */
export const renderFindings = Effect.fn(function* renderFindings(
  root: string,
  findings: readonly Finding[],
): Effect.fn.Return<string, never, FileSystem.FileSystem | Path.Path> {
  if (Arr.isReadonlyArrayEmpty(findings)) {
    return "";
  }
  const { default: widthOf } = yield* Effect.promise(() => import("string-width"));
  const sources = yield* readSources(root, findings);
  const page: Page = { sources, gutter: gutterOf(findings), widthOf };
  return pipe(findings, Arr.map(blockOf(page)), Arr.join("\n\n"));
});
