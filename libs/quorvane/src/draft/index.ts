import {
  Array as Arr,
  Effect,
  HashMap,
  Match,
  Option,
  Order,
  Predicate,
  Result,
  Schema,
  SchemaAST,
  SchemaIssue,
  String as Str,
  pipe,
} from "effect";
import { parse } from "oxc-parser";
import type { Comment, Program } from "oxc-parser";

import { TAG_FIELD } from "#/language/index.ts";
import type { Language } from "#/language/index.ts";

import { nearest } from "./nearest.ts";
import { keyOf, readProgram } from "./read.ts";
import type { Finding, Read, ValuePath } from "./read.ts";

/** @hime5 quorvane.draft.first */
const FIRST = 1;

/** @hime5 quorvane.draft.position */
interface Position {
  readonly line: number;
  readonly column: number;
}

/** @hime5 quorvane.draft.diagnostic */
export interface Diagnostic extends Position {
  readonly code: string;
  readonly message: string;
}

export interface CheckedDraft<Root> {
  readonly diagnostics: readonly Diagnostic[];
  readonly value: Option.Option<Root>;
  readonly positionOf: (path: ValuePath) => Position;
}

interface Checking<Root> {
  readonly language: Language<Root>;
  readonly read: Read;
}

export const formatDiagnostic = (file: string, found: Diagnostic): string =>
  `${file}:${String(found.line)}:${String(found.column)} ${found.code} ${found.message}`;

const positionAt = (source: string, offset: number): Position => {
  const before = pipe(source, Str.slice(Str.length(""), offset), Str.split("\n"));
  return { line: before.length, column: Str.length(Arr.lastNonEmpty(before)) + FIRST };
};

const diagnosticOf = (source: string, { offset, code, message }: Finding): Diagnostic => ({
  ...positionAt(source, offset),
  code,
  message,
});

const positioned = (source: string, findings: readonly Finding[]): readonly Diagnostic[] =>
  pipe(
    findings,
    Arr.sortWith((found: Finding) => found.offset, Order.Number),
    Arr.map((found) => diagnosticOf(source, found)),
  );

const offsetOf = (offsets: HashMap.HashMap<string, number>, path: ValuePath): number =>
  pipe(
    HashMap.get(offsets, keyOf(path)),
    Option.getOrElse(() => {
      if (Arr.isReadonlyArrayEmpty(path)) {
        return Str.length("");
      }
      return offsetOf(offsets, pipe(path, Arr.dropRight(FIRST)));
    }),
  );

const segmentOf = (segment: unknown): string | number => {
  if (Predicate.hasProperty(segment, "key")) {
    return String(segment.key);
  }
  if (Predicate.isNumber(segment)) {
    return segment;
  }
  return String(segment);
};

const keysOf = (ast: SchemaAST.AST): readonly string[] => {
  if (!SchemaAST.isObjects(ast)) {
    return [];
  }
  return pipe(
    ast.propertySignatures,
    Arr.map(({ name }) => String(name)),
    Arr.filter((name) => name !== TAG_FIELD),
  );
};

const unknownKeysOf = (
  issue: SchemaIssue.Issue,
  path: ValuePath,
): readonly (readonly [path: string, known: readonly string[]])[] =>
  Match.value(issue).pipe(
    Match.tag("Pointer", (pointer) =>
      unknownKeysOf(pointer.issue, [...path, ...pipe(pointer.path, Arr.map(segmentOf))]),
    ),
    Match.tag("Filter", "Encoding", (wrapped) => unknownKeysOf(wrapped.issue, path)),
    Match.tag("Composite", "AnyOf", ({ issues }) =>
      pipe(
        issues,
        Arr.flatMap((inner) => unknownKeysOf(inner, path)),
      ),
    ),
    Match.tag("UnexpectedKey", ({ ast }) => [[keyOf(path), keysOf(ast)] as const]),
    Match.orElse(() => []),
  );

const unknownKeyMessage = (path: ValuePath, known: readonly string[]): string =>
  pipe(
    Arr.last(path),
    Option.flatMap((key) => nearest(String(key), known)),
    Option.match({
      onNone: () =>
        Arr.match(known, {
          onEmpty: () => "no key can go here",
          onNonEmpty: (keys) =>
            `this key does not exist here. The keys are ${pipe(keys, Arr.join(", "))}`,
        }),
      onSome: (suggestion) => `this key does not exist here. Did you mean '${suggestion}'?`,
    }),
  );

const mismatchesOf = <Root>(
  { language, read }: Checking<Root>,
  issue: SchemaIssue.Issue,
): readonly Finding[] => {
  const offsets = HashMap.fromIterable(read.marks);
  const unknownKeys = HashMap.fromIterable(unknownKeysOf(issue, []));
  const format = SchemaIssue.makeFormatterStandardSchemaV1();
  return pipe(
    format(issue).issues,
    Arr.map((found) => {
      const path = pipe(found.path ?? [], Arr.map(segmentOf));
      const message = pipe(
        HashMap.get(unknownKeys, keyOf(path)),
        Option.map((known) => unknownKeyMessage(path, known)),
        Option.getOrElse(() => found.message),
      );
      return { path, message };
    }),
    Arr.filter(({ path }) => !pipe(read.denied, Arr.contains(keyOf(path)))),
    Arr.map(({ path, message }) => ({
      offset: offsetOf(offsets, path),
      code: `${language.name}/schema`,
      message: `${pipe(path, Arr.map(String), Arr.join("."))}: ${message}`,
    })),
  );
};

const violationsOf = <Root>({ language, read }: Checking<Root>, root: Root): readonly Finding[] => {
  const offsets = HashMap.fromIterable(read.marks);
  return pipe(
    language.rules,
    Arr.flatMap((rule) =>
      pipe(
        rule.check(root),
        Arr.map(({ path, message }) => ({
          offset: offsetOf(offsets, path),
          code: `${language.name}/${rule.name}`,
          message,
        })),
      ),
    ),
  );
};

const decodedOf = <Root>(
  checking: Checking<Root>,
  value: unknown,
): { readonly findings: readonly Finding[]; readonly root: Option.Option<Root> } => {
  const decode = Schema.decodeUnknownResult(checking.language.schema, {
    errors: "all",
    onExcessProperty: "error",
  });
  const decoded = decode(value);
  if (Result.isFailure(decoded)) {
    return { findings: mismatchesOf(checking, decoded.failure.issue), root: Option.none() };
  }
  return { findings: violationsOf(checking, decoded.success), root: Option.some(decoded.success) };
};

export const checkProgram = <Root>(
  language: Language<Root>,
  source: string,
  parsed: { readonly program: Program; readonly comments: readonly Comment[] },
): CheckedDraft<Root> => {
  const read = readProgram(language, parsed.program, parsed.comments);
  const decoded = pipe(
    read.value,
    Option.map((value) => decodedOf({ language, read }, value)),
    Option.getOrElse(() => ({ findings: [], root: Option.none<Root>() })),
  );
  const findings = [...read.findings, ...decoded.findings];
  return {
    diagnostics: positioned(source, findings),
    value: pipe(
      decoded.root,
      Option.filter(() => Arr.isReadonlyArrayEmpty(findings)),
    ),
    positionOf: (path) => positionAt(source, offsetOf(HashMap.fromIterable(read.marks), path)),
  };
};

export const checkDraft = Effect.fn(function* checkDraft<Root>(
  language: Language<Root>,
  source: string,
  file: string,
) {
  const parsed = yield* Effect.promise(() =>
    parse(file, source, { lang: "ts", sourceType: "module" }),
  );
  if (Arr.isReadonlyArrayEmpty(parsed.errors)) {
    return checkProgram(language, source, parsed);
  }
  const broken = pipe(
    parsed.errors,
    Arr.map((error) => ({
      offset: pipe(
        Arr.head(error.labels),
        Option.map(({ start }) => start),
        Option.getOrElse(() => Str.length("")),
      ),
      code: `${language.name}/parse`,
      message: error.message,
    })),
  );
  return {
    diagnostics: positioned(source, broken),
    value: Option.none<Root>(),
    positionOf: (): Position => positionAt(source, Str.length("")),
  };
});

const taggedError = Schema.TaggedError;

export class DraftError extends taggedError<DraftError, { readonly brand: unique symbol }>()(
  "DraftError",
  { message: Schema.String },
) {}

export const readDraft = Effect.fn(function* readDraft<Root>(
  language: Language<Root>,
  source: string,
  file: string,
) {
  const checked = yield* checkDraft(language, source, file);
  if (Option.isNone(checked.value)) {
    const lines = pipe(
      checked.diagnostics,
      Arr.map((found) => formatDiagnostic(file, found)),
    );
    return yield* DraftError.make({ message: pipe(lines, Arr.join("\n")) });
  }
  return checked.value.value;
});
