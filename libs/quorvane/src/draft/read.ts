import { Array as Arr, Match, Option, Predicate, Record as Rec, String as Str, pipe } from "effect";
import type {
  ArrayExpression,
  CallExpression,
  Comment,
  Expression,
  ObjectExpression,
  Program,
  UnaryExpression,
} from "oxc-parser";

import { TAG_FIELD } from "#/language/index.ts";
import type { Language } from "#/language/index.ts";

import { nearest } from "./nearest.ts";

/** @hime5 quorvane.draft.directives */
const DIRECTIVES = ["oxlint-", "eslint-", "@ts-"] as const;

/** @hime5 quorvane.draft.path-separator */
const PATH_SEPARATOR = "\u0000";

/** @hime5 quorvane.draft.one */
const ONE = 1;

/** @hime5 quorvane.draft.finding */
export interface Finding {
  readonly offset: number;
  readonly code: string;
  readonly message: string;
}

/** @hime5 quorvane.draft.mark */
export type Mark = readonly [path: string, offset: number];

/** @hime5 quorvane.draft.read */
export interface Read {
  readonly value: Option.Option<unknown>;
  readonly findings: readonly Finding[];
  readonly marks: readonly Mark[];
  readonly denied: readonly string[];
}

/** @hime5 quorvane.draft.path */
export type ValuePath = readonly (string | number)[];

/** @hime5 quorvane.draft.reader */
type Reader = Pick<Language, "name" | "from" | "nodes" | "roots"> & {
  readonly imported: readonly string[];
};

/** @hime5 quorvane.draft.spot */
interface Spot {
  readonly reader: Reader;
  readonly path: ValuePath;
}

/** @hime5 quorvane.draft.recur */
type Recur = (spot: Spot, expression: Expression) => Read;

type Member = Extract<ObjectExpression["properties"][number], { readonly type: "Property" }>;

type Statement = Program["body"][number];

/** @hime5 quorvane.draft.entry */
interface Entry {
  readonly name: Option.Option<string>;
  readonly start: number;
  readonly read: Read;
}

export const keyOf = (path: ValuePath): string =>
  pipe(path, Arr.map(String), Arr.join(PATH_SEPARATOR));

const nothing: Read = { value: Option.none(), findings: [], marks: [], denied: [] };

const merged = (reads: readonly Read[]): Read => ({
  value: Option.none(),
  findings: pipe(
    reads,
    Arr.flatMap((read) => read.findings),
  ),
  marks: pipe(
    reads,
    Arr.flatMap((read) => read.marks),
  ),
  denied: pipe(
    reads,
    Arr.flatMap((read) => read.denied),
  ),
});

const deny = (reader: Reader, offset: number, message: string): Read => ({
  ...nothing,
  findings: [{ offset, code: `${reader.name}/syntax`, message }],
});

const allowedIn = ({ nodes, roots }: Reader): string => {
  const calls = pipe(
    Rec.keys(nodes),
    Arr.filter((name) => !pipe(roots, Arr.contains(name))),
    Arr.map((name) => `${name}(…)`),
  );
  const forms = ["strings", "numbers", "booleans", "null", "arrays", "objects", ...calls];
  return `Only ${pipe(forms, Arr.join(", "))} can go here`;
};

const given = (value: unknown): Read => ({ ...nothing, value: Option.some(value) });

const nameOf = ({ key }: Member): Option.Option<string> => {
  if (key.type === "Identifier") {
    return Option.some(key.name);
  }
  if (key.type === "Literal") {
    return Option.liftPredicate(key.value, Str.isString);
  }
  return Option.none();
};

const isPlain = (property: Member): boolean =>
  property.kind === "init" && !property.computed && !property.shorthand && !property.method;

const namedEntry = (spot: Spot, property: Member, recur: Recur): Entry => {
  const name = Option.filter(nameOf(property), (found) => found !== "__proto__");
  if (Option.isNone(name)) {
    const message = "a property name must be a plain name or string";
    return { name, start: property.start, read: deny(spot.reader, property.key.start, message) };
  }
  const path = pipe(spot.path, Arr.append(name.value));
  const read = recur({ reader: spot.reader, path }, property.value);
  return { name, start: property.start, read };
};

const entryOf = (
  spot: Spot,
  property: ObjectExpression["properties"][number],
  recur: Recur,
): Entry => {
  if (property.type === "Property" && isPlain(property)) {
    return namedEntry(spot, property, recur);
  }
  const message = "write every property as name: value, without spread or accessors";
  return {
    name: Option.none(),
    start: property.start,
    read: deny(spot.reader, property.start, message),
  };
};

const duplicatesOf = (reader: Reader, entries: readonly Entry[]): Read =>
  merged(
    pipe(
      entries,
      Arr.filter((entry, index) =>
        Option.exists(entry.name, (name) =>
          pipe(
            entries,
            Arr.take(index),
            Arr.some((earlier) => Option.contains(earlier.name, name)),
          ),
        ),
      ),
      Arr.map(({ start }) => deny(reader, start, "a property is written twice")),
    ),
  );

const objectOf = (spot: Spot, object: ObjectExpression, recur: Recur): Read => {
  const entries = pipe(
    object.properties,
    Arr.map((property) => entryOf(spot, property, recur)),
  );
  const named = pipe(
    entries,
    Arr.map(({ name, read, start }) =>
      pipe(
        name,
        Option.map((key) => ({ key, read, start, at: keyOf(pipe(spot.path, Arr.append(key))) })),
      ),
    ),
    Arr.getSomes,
  );
  const reads = merged([
    ...pipe(
      entries,
      Arr.map(({ read }) => read),
    ),
    duplicatesOf(spot.reader, entries),
  ]);
  const values = pipe(
    named,
    Arr.map(({ key, read }) =>
      pipe(
        read.value,
        Option.map((value) => [key, value] as const),
      ),
    ),
    Arr.getSomes,
  );
  const marks = pipe(
    named,
    Arr.map(({ at, start }): Mark => [at, start]),
  );
  const unread = pipe(
    named,
    Arr.filter(({ read }) => Option.isNone(read.value)),
    Arr.map(({ at }) => at),
  );
  return {
    findings: reads.findings,
    value: Option.some(Rec.fromEntries(values)),
    marks: [...reads.marks, [keyOf(spot.path), object.start], ...marks],
    denied: [...reads.denied, ...unread],
  };
};

const elementOf = (
  spot: Spot,
  element: ArrayExpression["elements"][number],
  at: { readonly start: number; readonly recur: Recur },
): { readonly start: number; readonly read: Read } => {
  if (element === null || element.type === "SpreadElement") {
    return { start: at.start, read: deny(spot.reader, at.start, "no holes or spread") };
  }
  return { start: element.start, read: at.recur(spot, element) };
};

const arrayOf = (spot: Spot, array: ArrayExpression, recur: Recur): Read => {
  const elements = pipe(
    array.elements,
    Arr.map((element, index) => {
      const path = pipe(spot.path, Arr.append(index));
      const inner = { reader: spot.reader, path };
      return { at: keyOf(path), ...elementOf(inner, element, { start: array.start, recur }) };
    }),
  );
  const reads = merged(
    pipe(
      elements,
      Arr.map(({ read }) => read),
    ),
  );
  const unread = pipe(
    elements,
    Arr.filter(({ read }) => Option.isNone(read.value)),
    Arr.map(({ at }) => at),
  );
  const marks = pipe(
    elements,
    Arr.map(({ at, start }): Mark => [at, start]),
  );
  return {
    findings: reads.findings,
    value: Option.some(
      pipe(
        elements,
        Arr.map(({ read }) => Option.getOrNull(read.value)),
      ),
    ),
    marks: [...reads.marks, [keyOf(spot.path), array.start], ...marks],
    denied: [...reads.denied, ...unread],
  };
};

const unknownKey = (
  reader: Reader,
  call: { readonly name: string; readonly known: readonly string[] },
  property: Member,
): Option.Option<Finding> =>
  pipe(
    nameOf(property),
    Option.filter((key) => !pipe(call.known, Arr.contains(key))),
    Option.map((key) => {
      const hint = Option.match(nearest(key, call.known), {
        onNone: () => ` ${call.name} has ${pipe(call.known, Arr.join(", "))}.`,
        onSome: (suggestion) => ` Did you mean '${suggestion}'?`,
      });
      const message = `'${key}' does not exist in ${call.name}.${hint}`;
      return { offset: property.start, code: `${reader.name}/schema`, message };
    }),
  );

const unknownKeysOf = (
  reader: Reader,
  call: { readonly name: string; readonly known: readonly string[] },
  object: ObjectExpression,
): readonly Finding[] =>
  pipe(
    object.properties,
    Arr.map((property) => {
      if (property.type === "Property") {
        return unknownKey(reader, call, property);
      }
      return Option.none();
    }),
    Arr.getSomes,
  );

const argumentOf = (call: CallExpression): Option.Option<ObjectExpression> =>
  pipe(
    Arr.head(call.arguments),
    Option.filter(() => call.arguments.length === ONE && !call.optional),
    Option.filter((argument): argument is ObjectExpression => argument.type === "ObjectExpression"),
  );

const tagged = (read: Read, name: string, isTagged: boolean): Read => {
  if (!isTagged) {
    return read;
  }
  const value = pipe(
    read.value,
    Option.filter(Predicate.isReadonlyObject),
    Option.map((object) => ({ ...object, [TAG_FIELD]: name })),
  );
  return { ...read, value };
};

const builtOf = (
  spot: Spot,
  call: { readonly name: string; readonly start: number; readonly argument: ObjectExpression },
  recur: Recur,
): Read => {
  const fields = pipe(
    Rec.get(spot.reader.nodes, call.name),
    Option.map((node) => Rec.keys(node.fields)),
    Option.getOrElse(() => Arr.empty<string>()),
  );
  const known = pipe(
    fields,
    Arr.filter((field) => field !== TAG_FIELD),
  );
  const written = objectOf(spot, call.argument, recur);
  const read = tagged(written, call.name, pipe(fields, Arr.contains(TAG_FIELD)));
  const unknown = unknownKeysOf(spot.reader, { name: call.name, known }, call.argument);
  return {
    ...read,
    findings: [...read.findings, ...unknown],
    marks: [[keyOf(spot.path), call.start], ...read.marks],
  };
};

const callOf = (spot: Spot, call: CallExpression, recur: Recur): Read => {
  const { callee, start } = call;
  const { reader } = spot;
  if (callee.type !== "Identifier" || !pipe(reader.imported, Arr.contains(callee.name))) {
    return deny(reader, start, `this call was not imported. ${allowedIn(reader)}`);
  }
  const { name } = callee;
  return Option.match(argumentOf(call), {
    onNone: () => deny(reader, start, `write ${name}({ ... }) with one object`),
    onSome: (argument) => builtOf(spot, { name, start, argument }, recur),
  });
};

const literalOf = (reader: Reader, literal: Expression & { readonly value: unknown }): Read => {
  const { value } = literal;
  if (value === null || pipe(["string", "number", "boolean"], Arr.contains(typeof value))) {
    return given(value);
  }
  return deny(reader, literal.start, `this literal is not allowed. ${allowedIn(reader)}`);
};

const negativeOf = (reader: Reader, negated: UnaryExpression): Read => {
  const { argument, operator, start } = negated;
  if (operator === "-" && argument.type === "Literal" && Predicate.isNumber(argument.value)) {
    return given(-argument.value);
  }
  return deny(reader, start, `this form is not allowed here. ${allowedIn(reader)}`);
};

const valueOf = (spot: Spot, expression: Expression): Read =>
  Match.value(expression).pipe(
    Match.when({ type: "Literal" }, (literal) => literalOf(spot.reader, literal)),
    Match.when({ type: "UnaryExpression" }, (negated) => negativeOf(spot.reader, negated)),
    Match.when({ type: "TemplateLiteral" }, (template) =>
      pipe(
        Arr.head(template.quasis),
        Option.filter(() => Arr.isReadonlyArrayEmpty(template.expressions)),
        Option.flatMap((quasi) => Option.fromNullishOr(quasi.value.cooked)),
        Option.match({
          onNone: () => deny(spot.reader, template.start, "a template must not have placeholders"),
          onSome: given,
        }),
      ),
    ),
    Match.when({ type: "ObjectExpression" }, (object) => objectOf(spot, object, valueOf)),
    Match.when({ type: "ArrayExpression" }, (array) => arrayOf(spot, array, valueOf)),
    Match.when({ type: "CallExpression" }, (call) => callOf(spot, call, valueOf)),
    Match.orElse(({ start }) =>
      deny(spot.reader, start, `this form is not allowed here. ${allowedIn(spot.reader)}`),
    ),
  );

const importedNames = (from: string, statement: Statement): readonly string[] => {
  if (statement.type !== "ImportDeclaration" || statement.source.value !== from) {
    return [];
  }
  return pipe(
    statement.specifiers,
    Arr.map((specifier) => {
      if (specifier.type !== "ImportSpecifier" || specifier.imported.type !== "Identifier") {
        return Option.none();
      }
      const { name } = specifier.imported;
      return Option.liftPredicate(specifier.local.name, (local) => local === name);
    }),
    Arr.getSomes,
  );
};

const isImport = (from: string, statement: Statement): boolean =>
  statement.type === "ImportDeclaration" &&
  statement.source.value === from &&
  importedNames(from, statement).length === statement.specifiers.length;

const rootCallsOf = ({ roots }: Reader): string =>
  pipe(
    roots,
    Arr.map((root) => `${root}({ … })`),
    Arr.join(" or "),
  );

const exportOf = (reader: Reader, statement: Statement): Read => {
  const { roots, from } = reader;
  if (statement.type !== "ExportDefaultDeclaration") {
    const only = `only an import from "${from}" and one export default are allowed`;
    return deny(reader, statement.start, only);
  }
  const { declaration } = statement;
  if (
    declaration.type === "CallExpression" &&
    declaration.callee.type === "Identifier" &&
    pipe(roots, Arr.contains(declaration.callee.name))
  ) {
    return valueOf({ reader, path: [] }, declaration);
  }
  return deny(reader, statement.start, `export default must be ${rootCallsOf(reader)}`);
};

const switchedOff = (reader: Reader, comments: readonly Comment[]): Read =>
  merged(
    pipe(
      comments,
      Arr.filter(({ value }) =>
        pipe(
          DIRECTIVES,
          Arr.some((directive) => pipe(Str.trim(value), Str.startsWith(directive))),
        ),
      ),
      Arr.map(({ start }) =>
        deny(reader, start, "comments that switch checks off are not allowed"),
      ),
    ),
  );

const missingExport = (reader: Reader, statements: readonly Statement[]): readonly Read[] => {
  const exports = pipe(
    statements,
    Arr.filter(({ type }) => type === "ExportDefaultDeclaration"),
  );
  if (exports.length === ONE) {
    return [];
  }
  return [deny(reader, Str.length(""), `write one export default ${rootCallsOf(reader)}`)];
};

export const readProgram = (
  language: Pick<Language, "name" | "from" | "nodes" | "roots">,
  program: Program,
  comments: readonly Comment[],
): Read => {
  const { name, from, nodes, roots } = language;
  const imported = pipe(
    program.body,
    Arr.flatMap((statement) => importedNames(from, statement)),
  );
  const reader: Reader = { name, from, nodes, roots, imported };
  const rest = pipe(
    program.body,
    Arr.filter((statement) => !isImport(from, statement)),
  );
  const exported = pipe(
    rest,
    Arr.map((statement) => exportOf(reader, statement)),
  );
  const all = merged([...exported, ...missingExport(reader, rest), switchedOff(reader, comments)]);
  const value = pipe(
    exported,
    Arr.findFirst((read) => Option.isSome(read.value)),
    Option.flatMap((read) => read.value),
  );
  return { ...all, value };
};
