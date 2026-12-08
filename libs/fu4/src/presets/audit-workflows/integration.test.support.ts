import { groupOf } from "@r_masseater/node-repo/text";
import { Array as Arr, Option, String as Str, pipe } from "effect";

/** @hime5 fu4.test.integration.zizmor-audit-dir Directory of zizmor's upstream audit snapshot tests that the integration test replays against fu4. */
export const ZIZMOR_TESTS = "fixtures/zizmor-tests/audit";

/** @hime5 fu4.test.integration.known-failures-file File listing the zizmor snapshot cases that fu4 is known not to reproduce yet. */
export const KNOWN = "fixtures/zizmor-tests-known-failures.txt";

/** @hime5 fu4.test.integration.rust-function-pattern Matches the start of each Rust test function in a zizmor test source so its body can be cut out. */
const FUNCTION = /\nfn (?<name>\w+)\(\)/gu;

/** @hime5 fu4.test.integration.snapshot-assert-marker Marker of an insta snapshot assertion, where each expected zizmor output begins. */
const ASSERT = "insta::assert_snapshot!(";

/** @hime5 fu4.test.integration.snapshot-literal-pattern Matches the opening of the inline snapshot string literal, plain or raw with hashes. */
const SNAPSHOT = /@(?<raw>r#*)?"/u;

/** @hime5 fu4.test.integration.input-pattern Captures every workflow or action file a zizmor test passes as input under test. */
const INPUT = /\.input\(\s*input_under_test\(\s*"(?<path>[^"]+)"/gu;

/** @hime5 fu4.test.integration.config-pattern Captures the zizmor configuration file a test passes, if any. */
const CONFIG = /\.config\(\s*input_under_test\(\s*"(?<path>[^"]+)"/u;

/** @hime5 fu4.test.integration.args-pattern Captures the command-line argument lists a zizmor test passes. */
const ARGS = /\.args\(\[(?<list>[^\]]*)\]\)/gu;

/** @hime5 fu4.test.integration.quoted-pattern Picks each double-quoted string out of an argument list. */
const QUOTED = /"(?<text>[^"]*)"/gu;

/** @hime5 fu4.test.integration.finding-header-pattern Matches the first line of a zizmor finding, with its level and audit identifier. */
const HEADER = /^\s*(?<level>error|warning|help|info)\[(?<ident>[\w-]+)\]:/u;

/** @hime5 fu4.test.integration.finding-location-pattern Matches the location line under a zizmor finding header, giving path, line and column. */
const ARROW = /^\s*-->\s+(?<path>\S+):(?<line>\d+):(?<column>\d+)\s*$/u;

/** @hime5 fu4.test.integration.input-placeholder Placeholder zizmor prints in front of input paths, removed so paths compare with fu4's. */
const INPUT_MARK = /^@@INPUT@@\/?/u;

/** @hime5 fu4.test.integration.escape-pattern Matches a backslash escape inside a plain Rust string so it can be unescaped. */
const ESCAPE = /\\(?<char>.)/gsu;

/** @hime5 fu4.test.integration.start-index Index of the whole match in a regular expression result and the start of a slice. */
const START = 0;

/** @hime5 fu4.test.integration.raw-prefix-length Characters to skip before the hashes of a raw string prefix, which starts with r. */
const PREFIX = 1;

/** @hime5 fu4.test.integration.next-step Step to the following line, function or character while scanning. */
const NEXT = 1;

/** @hime5 fu4.test.integration.severity-levels Maps zizmor's diagnostic levels to the severity names fu4 reports. */
const LEVELS: ReadonlyMap<string, string> = new Map([
  ["error", "High"],
  ["warning", "Medium"],
  ["help", "Low"],
  ["info", "Informational"],
]);

export interface Invocation {
  readonly inputs: readonly string[];
  readonly config: Option.Option<string>;
  readonly args: readonly string[];
  readonly unsupported: readonly string[];
}

export interface SnapshotCase {
  readonly id: string;
  readonly invocation: Invocation;
  readonly expected: readonly string[];
}

const groupsOf = (pattern: RegExp, text: string, group: string): readonly string[] =>
  pipe(
    Arr.fromIterable(Str.matchAll(pattern)(text)),
    Arr.flatMap((match) => Option.toArray(groupOf(group)(match))),
  );

const firstGroup = (pattern: RegExp, text: string, group: string): Option.Option<string> =>
  groupOf(group)(pattern.exec(text));

/** @hime5 fu4.test.integration.unsupported-features Test harness features zizmor uses that fu4 cannot replay, each with the reason a case is skipped. */
const UNSUPPORTED: readonly (readonly [string, string])[] = [
  [".diff(", "fix"],
  ["workspace.path()", "workspace"],
  ["NetworkMode::AssertOnline", "online"],
  ["OutputMode::", "output"],
  ["expects_failure(", "failure"],
  [".stdin(", "stdin"],
];

const unsupportedIn = (chain: string): readonly string[] =>
  pipe(
    UNSUPPORTED,
    Arr.filter(([needle]) => Str.includes(needle)(chain)),
    Arr.map(([, reason]) => reason),
  );

const invocationOf = (chain: string): Invocation => ({
  inputs: groupsOf(INPUT, chain, "path"),
  config: firstGroup(CONFIG, chain, "path"),
  args: pipe(
    groupsOf(ARGS, chain, "list"),
    Arr.flatMap((list) => groupsOf(QUOTED, list, "text")),
  ),
  unsupported: unsupportedIn(chain),
});

const quotedEnd = (text: string, start: number): number => {
  let at = start;
  while (at < text.length && text[at] !== '"') {
    at += Number(text[at] === "\\") + NEXT;
  }
  return at;
};

interface Literal {
  readonly chain: string;
  readonly body: string;
}

const rawBody = (chunk: string, start: number, hashes: string): string =>
  Option.match(Str.indexOf(`"${hashes}`)(Str.slice(start)(chunk)), {
    onNone: () => Str.slice(start)(chunk),
    onSome: (length) => Str.slice(start, start + length)(chunk),
  });

const quotedBody = (chunk: string, start: number): string =>
  Str.replaceAll(ESCAPE, "$<char>")(Str.slice(start, quotedEnd(chunk, start))(chunk));

const literalIn = (chunk: string): Option.Option<Literal> =>
  pipe(
    Option.fromNullishOr(SNAPSHOT.exec(chunk)),
    Option.map((match) => {
      const start = match.index + match[START].length;
      const body = Option.match(groupOf("raw")(match), {
        onNone: () => quotedBody(chunk, start),
        onSome: (raw) => rawBody(chunk, start, Str.slice(PREFIX)(raw)),
      });
      return { chain: Str.slice(START, match.index)(chunk), body };
    }),
  );

const pathKey = (path: string): string => Str.replace(INPUT_MARK, "")(path);

const lineAt = (lines: readonly string[], index: number): string =>
  Option.getOrElse(Arr.get(lines, index), () => "");

const findingAt = (lines: readonly string[], index: number): Option.Option<string> =>
  Option.gen(function* finding() {
    const header = yield* Option.fromNullishOr(HEADER.exec(lineAt(lines, index)));
    const arrow = yield* Option.fromNullishOr(ARROW.exec(lineAt(lines, index + NEXT)));
    const level = yield* groupOf("level")(header);
    const ident = yield* groupOf("ident")(header);
    const severity = yield* Option.fromNullishOr(LEVELS.get(level));
    const path = yield* groupOf("path")(arrow);
    const line = yield* groupOf("line")(arrow);
    const column = yield* groupOf("column")(arrow);
    return `${pathKey(path)}:${line}:${column} ${ident} ${severity}`;
  });

const findingsIn = (body: string): readonly string[] => {
  const lines = Str.split("\n")(body);
  const found = pipe(
    Arr.makeBy(lines.length, (index) => findingAt(lines, index)),
    Arr.flatMap(Option.toArray),
  );
  return Arr.sort(found, Str.Order);
};

const functionsIn = (source: string): readonly (readonly [string, string])[] => {
  const starts = Arr.fromIterable(Str.matchAll(FUNCTION)(source));
  return pipe(
    starts,
    Arr.map((match, index) => {
      const begin = match.index;
      const end = Option.match(Arr.get(starts, index + NEXT), {
        onNone: () => source.length,
        onSome: (next) => next.index,
      });
      const name = Option.getOrElse(groupOf("name")(match), () => "");
      return [name, Str.slice(begin, end)(source)] as const;
    }),
  );
};

const casesOfFunction =
  (file: string) =>
  ([name, body]: readonly [string, string]): readonly SnapshotCase[] =>
    pipe(
      Arr.drop(Str.split(ASSERT)(body), NEXT),
      Arr.flatMap((chunk) => Option.toArray(literalIn(chunk))),
      Arr.map((literal, index) => ({
        id: `${file}::${name}#${String(index)}`,
        invocation: invocationOf(literal.chain),
        expected: findingsIn(literal.body),
      })),
    );

export const casesIn =
  (file: string) =>
  (source: string): readonly SnapshotCase[] =>
    pipe(functionsIn(source), Arr.flatMap(casesOfFunction(file)));

export const knownIds = (text: string): readonly string[] =>
  pipe(
    Str.split("\n")(text),
    Arr.map((line) => Str.trim(Arr.headNonEmpty(Str.split(" #")(line)))),
    Arr.filter(Str.isNonEmpty),
  );
