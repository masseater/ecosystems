import { groupOf } from "@r_masseater/node-repo/text";
import { Array as Arr, Option, String as Str, pipe } from "effect";

/**
 * Directory of zizmor's upstream audit snapshot tests that the integration test replays against
 * fu4.
 * @hime5 fu4.test.integration.zizmor-audit-dir
 */
export const ZIZMOR_TESTS = "fixtures/zizmor-tests/audit";

/**
 * File listing the zizmor snapshot cases that fu4 is known not to reproduce yet.
 * @hime5 fu4.test.integration.known-failures-file
 */
export const KNOWN = "fixtures/zizmor-tests-known-failures.txt";

/**
 * Matches the start of each Rust test function in a zizmor test source so its body can be cut out.
 * @hime5 fu4.test.integration.rust-function-pattern
 */
const FUNCTION = /\nfn (?<name>\w+)\(\)/gu;

/**
 * Marker of an insta snapshot assertion, where each expected zizmor output begins.
 * @hime5 fu4.test.integration.snapshot-assert-marker
 */
const ASSERT = "insta::assert_snapshot!(";

/**
 * Matches the opening of the inline snapshot string literal, plain or raw with hashes.
 * @hime5 fu4.test.integration.snapshot-literal-pattern
 */
const SNAPSHOT = /@(?<raw>r#*)?"/u;

/**
 * Captures every workflow or action file a zizmor test passes as input under test.
 * @hime5 fu4.test.integration.input-pattern
 */
const INPUT = /\.input\(\s*input_under_test\(\s*"(?<path>[^"]+)"/gu;

/**
 * Captures the zizmor configuration file a test passes, if any.
 * @hime5 fu4.test.integration.config-pattern
 */
const CONFIG = /\.config\(\s*input_under_test\(\s*"(?<path>[^"]+)"/u;

/**
 * Captures the command-line argument lists a zizmor test passes.
 * @hime5 fu4.test.integration.args-pattern
 */
const ARGS = /\.args\(\[(?<list>[^\]]*)\]\)/gu;

/**
 * Picks each double-quoted string out of an argument list.
 * @hime5 fu4.test.integration.quoted-pattern
 */
const QUOTED = /"(?<text>[^"]*)"/gu;

/**
 * Matches the first line of a zizmor finding, with its level and audit identifier.
 * @hime5 fu4.test.integration.finding-header-pattern
 */
const HEADER = /^\s*(?<level>error|warning|help|info)\[(?<ident>[\w-]+)\]:/u;

/**
 * Matches the location line under a zizmor finding header, giving path, line and column.
 * @hime5 fu4.test.integration.finding-location-pattern
 */
const ARROW = /^\s*-->\s+(?<path>\S+):(?<line>\d+):(?<column>\d+)\s*$/u;

/**
 * Placeholder zizmor prints in front of input paths, removed so paths compare with fu4's.
 * @hime5 fu4.test.integration.input-placeholder
 */
const INPUT_MARK = /^@@INPUT@@\/?/u;

/**
 * Matches a backslash escape inside a plain Rust string so it can be unescaped.
 * @hime5 fu4.test.integration.escape-pattern
 */
const ESCAPE = /\\(?<char>.)/gsu;

/**
 * Index of the whole match in a regular expression result and the start of a slice.
 * @hime5 fu4.test.integration.start-index
 */
const START = 0;

/**
 * Characters to skip before the hashes of a raw string prefix, which starts with r.
 * @hime5 fu4.test.integration.raw-prefix-length
 */
const PREFIX = 1;

/**
 * Step to the following line, function or character while scanning.
 * @hime5 fu4.test.integration.next-step
 */
const NEXT = 1;

/**
 * Maps zizmor's diagnostic levels to the severity names fu4 reports.
 * @hime5 fu4.test.integration.severity-levels
 */
const LEVELS: ReadonlyMap<string, string> = new Map([
  ["error", "High"],
  ["warning", "Medium"],
  ["help", "Low"],
  ["info", "Informational"],
]);

/**
 * How one zizmor snapshot case runs: its inputs, config, arguments and the features fu4 cannot
 * replay.
 */
export interface Invocation {
  readonly inputs: readonly string[];
  readonly config: Option.Option<string>;
  readonly args: readonly string[];
  readonly unsupported: readonly string[];
}

/** One recorded zizmor run with its identifier, how it was invoked and the findings it expects. */
export interface SnapshotCase {
  readonly id: string;
  readonly invocation: Invocation;
  readonly expected: readonly string[];
}

/** Collects one named capture group from every match of a pattern in a text. */
const groupsOf = (pattern: RegExp, text: string, group: string): readonly string[] =>
  pipe(
    Arr.fromIterable(Str.matchAll(pattern)(text)),
    Arr.flatMap((match) => Option.toArray(groupOf(group)(match))),
  );

/** Reads one named capture group from the first match of a pattern, if it matches. */
const firstGroup = (pattern: RegExp, text: string, group: string): Option.Option<string> =>
  groupOf(group)(pattern.exec(text));

/**
 * Test harness features zizmor uses that fu4 cannot replay, each with the reason a case is skipped.
 * @hime5 fu4.test.integration.unsupported-features
 */
const UNSUPPORTED: readonly (readonly [string, string])[] = [
  [".diff(", "fix"],
  ["workspace.path()", "workspace"],
  ["NetworkMode::AssertOnline", "online"],
  ["OutputMode::", "output"],
  ["expects_failure(", "failure"],
  [".stdin(", "stdin"],
];

/** Lists the reasons a test call chain cannot be replayed by fu4. */
const unsupportedIn = (chain: string): readonly string[] =>
  pipe(
    UNSUPPORTED,
    Arr.filter(([needle]) => Str.includes(needle)(chain)),
    Arr.map(([, reason]) => reason),
  );

/**
 * Reads the inputs, config, arguments and unsupported features from the call chain before a
 * snapshot.
 */
const invocationOf = (chain: string): Invocation => ({
  inputs: groupsOf(INPUT, chain, "path"),
  config: firstGroup(CONFIG, chain, "path"),
  args: pipe(
    groupsOf(ARGS, chain, "list"),
    Arr.flatMap((list) => groupsOf(QUOTED, list, "text")),
  ),
  unsupported: unsupportedIn(chain),
});

/** Finds where a plain Rust string literal ends, skipping escaped characters. */
const quotedEnd = (text: string, start: number): number => {
  let at = start;
  while (at < text.length && text[at] !== '"') {
    at += Number(text[at] === "\\") + NEXT;
  }
  return at;
};

/** A snapshot assertion split into the call chain before it and the expected output text. */
interface Literal {
  readonly chain: string;
  readonly body: string;
}

/** Reads the text of a Rust raw string literal up to its closing quote and hashes. */
const rawBody = (chunk: string, start: number, hashes: string): string =>
  Option.match(Str.indexOf(`"${hashes}`)(Str.slice(start)(chunk)), {
    onNone: () => Str.slice(start)(chunk),
    onSome: (length) => Str.slice(start, start + length)(chunk),
  });

/** Reads and unescapes the text of a plain Rust string literal. */
const quotedBody = (chunk: string, start: number): string =>
  Str.replaceAll(ESCAPE, "$<char>")(Str.slice(start, quotedEnd(chunk, start))(chunk));

/**
 * Splits one snapshot assertion into its call chain and expected output, if it holds an inline
 * snapshot.
 */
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

/** Strips zizmor's input placeholder from a path so it matches the paths fu4 reports. */
const pathKey = (path: string): string => Str.replace(INPUT_MARK, "")(path);

/** Reads a line by index, giving an empty line past the end. */
const lineAt = (lines: readonly string[], index: number): string =>
  Option.getOrElse(Arr.get(lines, index), () => "");

/** Reads a zizmor finding starting at a line as location, audit identifier and severity. */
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

/** Lists the findings an expected snapshot output holds, sorted for comparison. */
const findingsIn = (body: string): readonly string[] => {
  const lines = Str.split("\n")(body);
  const found = pipe(
    Arr.makeBy(lines.length, (index) => findingAt(lines, index)),
    Arr.flatMap(Option.toArray),
  );
  return Arr.sort(found, Str.Order);
};

/** Splits a Rust test source into its test functions, each with its name and body. */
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

/** Turns every snapshot assertion in one test function into a numbered case. */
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

/** Reads every snapshot case from one zizmor Rust test source. */
export const casesIn =
  (file: string) =>
  (source: string): readonly SnapshotCase[] =>
    pipe(functionsIn(source), Arr.flatMap(casesOfFunction(file)));

/**
 * Reads the case identifiers listed in the known failures file, ignoring comments and blank lines.
 */
export const knownIds = (text: string): readonly string[] =>
  pipe(
    Str.split("\n")(text),
    Arr.map((line) => Str.trim(Arr.headNonEmpty(Str.split(" #")(line)))),
    Arr.filter(Str.isNonEmpty),
  );
