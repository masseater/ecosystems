import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";
import type { HttpClient } from "effect/http";
import type { TableRow } from "mdast";

import type { GenerateDataError } from "./errors.ts";
import { fetchText } from "./fetch.ts";
import { renderDocs } from "./liquid.ts";
import { codeAt, parseMarkdown } from "./markdown.ts";
import { CONTEXTS, RUNNER_GITHUB_CONTEXT } from "./sources.ts";

/** @hime5 fu4.generate-data.contexts.path-separator */
const SEPARATOR = ".";

/** @hime5 fu4.generate-data.contexts.path-column */
const PATH_COLUMN = 0;

/** @hime5 fu4.generate-data.contexts.type-column */
const TYPE_COLUMN = 1;

/** @hime5 fu4.generate-data.contexts.single-segment */
const SINGLE = 1;

/** @hime5 fu4.generate-data.contexts.github-context */
const GITHUB = "github";

/** @hime5 fu4.generate-data.contexts.string-type */
const STRING = "string";

/** @hime5 fu4.generate-data.contexts.allowlist */
const ALLOWLIST = /_contextEnvAllowlist[^{]*\{(?<body>[^}]*)\}/u;

/** @hime5 fu4.generate-data.contexts.quoted-name */
const QUOTED = /"(?<name>[^"]+)"/gu;

/** @hime5 fu4.generate-data.contexts.context-tree */
export interface ContextTree {
  readonly [key: string]: string | ContextTree;
}

/** @hime5 fu4.generate-data.contexts.row */
type Row = readonly [readonly string[], string];

const splitPath = Str.split(SEPARATOR);

const rowOf = (row: TableRow): Option.Option<Row> =>
  Option.all([pipe(codeAt(PATH_COLUMN)(row), Option.map(splitPath)), codeAt(TYPE_COLUMN)(row)]);

/** @hime5 fu4.generate-data.contexts.type-name */
const TYPE_NAME = /^[a-z]+$/u;

/** @hime5 fu4.generate-data.contexts.next-step */
const NEXT = 1;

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

const documentedRows = (source: string): readonly Row[] =>
  pipe(
    parseMarkdown(source).children,
    Arr.filter((node) => node.type === "table"),
    Arr.flatMap((table) => Arr.drop(table.children, NEXT)),
    Arr.map(rowOf),
    Arr.getSomes,
    Arr.filter(([path, type]) => path.length > SINGLE && TYPE_NAME.test(type)),
  );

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
 * @hime5 fu4.generate-data.contexts.contexts
 * @internal
 */
export const contexts: Effect.Effect<ContextTree, GenerateDataError, HttpClient.HttpClient> =
  Effect.gen(function* contexts() {
    const [docs, runner] = yield* Effect.all(
      [renderDocs(CONTEXTS), fetchText(RUNNER_GITHUB_CONTEXT)],
      { concurrency: "unbounded" },
    );
    return treeOf([...documentedRows(docs), ...runnerRows(runner)]);
  });
