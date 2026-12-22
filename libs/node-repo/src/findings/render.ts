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
import stringWidth from "string-width";

import { placeOf } from "./finding.ts";
import type { Finding } from "./finding.ts";

/** @hime5 node-repo.findings.render.first-column */
const FIRST_COLUMN = 1;

/** @hime5 node-repo.findings.render.first-line */
const FIRST_LINE = 1;

/** @hime5 node-repo.findings.render.single */
const SINGLE = 1;

/** @hime5 node-repo.findings.render.minimum-number-width */
const MINIMUM_NUMBER_WIDTH = 2;

/** @hime5 node-repo.findings.render.gutter-padding */
const GUTTER_PADDING = 2;

/** @hime5 node-repo.findings.render.no-line */
const NO_LINE = 0;

const byPlace: Order.Order<Finding> = Order.combine(
  Order.mapInput(Order.String, ({ file }: Finding) => file),
  Order.combine(
    Order.mapInput(Order.Number, ({ line }: Finding) => line ?? NO_LINE),
    Order.mapInput(Order.Number, ({ column }: Finding) => column ?? NO_LINE),
  ),
);

const keyOf = (finding: Finding): string =>
  `${finding.rule}\0${placeOf(finding)}\0${finding.message}`;

const lineAt = (text: string, line: number): Option.Option<string> =>
  pipe(Str.split(text, "\n"), Arr.get(line - FIRST_LINE));

/** @hime5 node-repo.findings.render.excerpt-line */
interface ExcerptLine {
  readonly line: number;
  readonly text: string;
}

const underlineOf = (finding: Finding, { text }: ExcerptLine): string => {
  const start = (finding.column ?? FIRST_COLUMN) - FIRST_COLUMN;
  const before = stringWidth(Str.slice(NO_LINE, start)(text));
  const rest = Str.slice(start)(text);
  const span = pipe(
    Option.fromUndefinedOr(finding.length),
    Option.map((length) => stringWidth(Str.slice(NO_LINE, length)(rest))),
    Option.getOrElse(() => stringWidth(rest)),
    Num.max(SINGLE),
  );
  return `${Str.repeat(before)(" ")}${Str.repeat(span)("─")}`;
};

const excerptOf = (finding: Finding, source: string, gutter: number): readonly string[] =>
  pipe(
    Option.fromUndefinedOr(finding.line),
    Option.flatMap((line) =>
      pipe(
        lineAt(source, line),
        Option.map((text): ExcerptLine => ({ line, text: Str.trimEnd(text) })),
      ),
    ),
    Option.match({
      onNone: () => [],
      onSome: (shown) => [
        ` ${Str.padStart(gutter - GUTTER_PADDING, " ")(String(shown.line))} │ ${shown.text}`,
        `${Str.repeat(gutter)(" ")}· ${underlineOf(finding, shown)}`,
      ],
    }),
  );

const blockOf =
  (sources: ReadonlyMap<string, string>, gutter: number) =>
  (finding: Finding): string =>
    pipe(
      [
        `  × ${finding.rule}: ${finding.message}`,
        `${Str.repeat(gutter)(" ")}╭─[${placeOf(finding)}]`,
        ...excerptOf(finding, sources.get(finding.file) ?? "", gutter),
        `${Str.repeat(gutter)(" ")}╰────`,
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

const readSources = (
  root: string,
  findings: readonly Finding[],
): Effect.Effect<ReadonlyMap<string, string>, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* read() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const files = pipe(
      findings,
      Arr.filter(({ line }) => Predicate.isNumber(line)),
      Arr.map(({ file }) => file),
      Arr.dedupe,
    );
    const pairs = yield* Effect.forEach(
      files,
      (file) =>
        fs.readFileString(path.resolve(root, file)).pipe(
          Effect.map((text) => Option.some([file, text] as const)),
          Effect.orElseSucceed(() => Option.none<readonly [string, string]>()),
        ),
      { concurrency: "unbounded" },
    );
    return new Map(Arr.getSomes(pairs));
  });

const isSame = (left: Finding, right: Finding): boolean => keyOf(left) === keyOf(right);

/** @internal */
export const distinctInOrder = (findings: readonly Finding[]): readonly Finding[] =>
  Arr.sort(Arr.dedupeWith(findings, isSame), byPlace);

/** @internal */
export const renderFindings = (
  root: string,
  findings: readonly Finding[],
): Effect.Effect<string, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* render() {
    const sources = yield* readSources(root, findings);
    const gutter = gutterOf(findings);
    return pipe(findings, Arr.map(blockOf(sources, gutter)), Arr.join("\n\n"));
  });
