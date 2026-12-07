import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";
import type { HttpClient } from "effect/http";
import type { TableRow } from "mdast";

import type { GenerateDataError } from "./errors.ts";
import { fetchText } from "./fetch.ts";
import { renderDocs } from "./liquid.ts";
import { codeAt, parseMarkdown } from "./markdown.ts";
import { CONTEXTS, RUNNER_GITHUB_CONTEXT } from "./sources.ts";

/**
 * Character separating the segments of a context property path.
 * @hime5 fu4.generate-data.contexts.path-separator
 */
const SEPARATOR = ".";

/**
 * Position of the property path column in a contexts docs table.
 * @hime5 fu4.generate-data.contexts.path-column
 */
const PATH_COLUMN = 0;

/**
 * Position of the value type column in a contexts docs table and in a row.
 * @hime5 fu4.generate-data.contexts.type-column
 */
const TYPE_COLUMN = 1;

/**
 * Path length of a bare context name, which describes the whole context rather than a property.
 * @hime5 fu4.generate-data.contexts.single-segment
 */
const SINGLE = 1;

/**
 * Name of the github context, under which the runner allowlist adds properties.
 * @hime5 fu4.generate-data.contexts.github-context
 */
const GITHUB = "github";

/**
 * Value type given to github context properties taken from the runner source.
 * @hime5 fu4.generate-data.contexts.string-type
 */
const STRING = "string";

/**
 * Matches the github context allowlist in the runner source and captures its body.
 * @hime5 fu4.generate-data.contexts.allowlist
 */
const ALLOWLIST = /_contextEnvAllowlist[^{]*\{(?<body>[^}]*)\}/u;

/**
 * Matches each quoted property name in the runner allowlist body.
 * @hime5 fu4.generate-data.contexts.quoted-name
 */
const QUOTED = /"(?<name>[^"]+)"/gu;

/** Expression contexts as nested properties, each leaf holding its value type. */
export interface ContextTree {
  readonly [key: string]: string | ContextTree;
}

/** A documented context property as its path segments and value type. */
type Row = readonly [readonly string[], string];

/** Splits a dotted context property path into segments. */
const splitPath = Str.split(SEPARATOR);

/** Reads a contexts docs table row into a property path and type. */
const rowOf = (row: TableRow): Option.Option<Row> =>
  Option.all([pipe(codeAt(PATH_COLUMN)(row), Option.map(splitPath)), codeAt(TYPE_COLUMN)(row)]);

/**
 * Matches a plain lowercase type name, so rows with compound or descriptive types are left out.
 * @hime5 fu4.generate-data.contexts.type-name
 */
const TYPE_NAME = /^[a-z]+$/u;

/**
 * Count of segments or rows to step past, such as a table's header row or a path's first segment.
 * @hime5 fu4.generate-data.contexts.next-step
 */
const NEXT = 1;

/** Nests property rows by their first path segment into a tree of contexts. */
const treeOf = (rows: readonly Row[]): ContextTree =>
  pipe(
    rows,
    Arr.groupBy(([path]) => Arr.join(Arr.take(path, NEXT), SEPARATOR)),
    Rec.map((group): string | ContextTree => {
      const deeper = pipe(
        group,
        Arr.filter(([path]) => path.length > SINGLE),
        Arr.map(([path, type]): Row => [Arr.drop(path, NEXT), type]),
      );
      if (Arr.isReadonlyArrayNonEmpty(deeper)) {
        return treeOf(deeper);
      }
      return Arr.headNonEmpty(group)[TYPE_COLUMN];
    }),
  );

/** Reads the property rows with a plain type from the tables of the contexts docs page. */
const documentedRows = (source: string): readonly Row[] =>
  pipe(
    parseMarkdown(source).children,
    Arr.filter((node) => node.type === "table"),
    Arr.flatMap((table) => Arr.drop(table.children, NEXT)),
    Arr.map(rowOf),
    Arr.getSomes,
    Arr.filter(([path, type]) => path.length > SINGLE && TYPE_NAME.test(type)),
  );

/** Reads the github context properties the runner allows from its source, typed as strings. */
const runnerRows = (source: string): readonly Row[] =>
  pipe(
    Option.fromNullishOr(ALLOWLIST.exec(source)),
    Option.flatMap((match) => Option.fromNullishOr(match.groups)),
    Option.flatMap((groups) => Rec.get(groups, "body")),
    Option.map((body) => [...Str.matchAll(QUOTED)(body)]),
    Option.getOrElse(Arr.empty<RegExpMatchArray>),
    Arr.map((match) =>
      pipe(
        Option.fromNullishOr(match.groups),
        Option.flatMap((groups) => Rec.get(groups, "name")),
      ),
    ),
    Arr.getSomes,
    Arr.map((name): Row => [[GITHUB, name], STRING]),
  );

/**
 * Generates the expression context tree from the GitHub docs and the runner source.
 * @internal
 * @hime5 fu4.generate-data.contexts.contexts
 */
export const contexts: Effect.Effect<ContextTree, GenerateDataError, HttpClient.HttpClient> =
  Effect.gen(function* contexts() {
    const [docs, runner] = yield* Effect.all(
      [renderDocs(CONTEXTS), fetchText(RUNNER_GITHUB_CONTEXT)],
      { concurrency: "unbounded" },
    );
    return treeOf([...documentedRows(docs), ...runnerRows(runner)]);
  });
