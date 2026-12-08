import { Array as Arr, Effect, Option, Record as Rec, Schema, String as Str, pipe } from "effect";
import type { HttpClient } from "effect/http";

import { GenerateDataError, failedWith } from "./errors.ts";
import { fetchText } from "./fetch.ts";
import { renderDocs } from "./liquid.ts";
import { bodyRows, cellsOf, listOf, parseMarkdown, sectionTitled, tablesOf } from "./markdown.ts";
import { CONTEXTS, WORKFLOW_PARSER_SCHEMA } from "./sources.ts";

/**
 * Matches an angle-bracketed segment such as <job_id> in a documented key, so documented keys can
 * be compared with schema paths.
 * @hime5 fu4.availability.placeholder
 */
const PLACEHOLDER = /<[^>]+>/gu;

/**
 * Segment that stands for any key under a mapping with loose values, both in schema paths and in
 * documented keys with placeholders.
 * @hime5 fu4.availability.wildcard
 */
const WILDCARD = "*";

/**
 * Marks an entry of a parser schema context list as a function rather than a context, since
 * functions are written with an opening parenthesis.
 * @hime5 fu4.availability.function-call
 */
const FUNCTION_CALL = "(";

/**
 * Definition in the workflow parser schema where the walk over every workflow key begins.
 * @hime5 fu4.availability.root
 */
const ROOT = "workflow-root";

/**
 * Joins the segments of a workflow key path such as jobs.*.steps.
 * @hime5 fu4.availability.separator
 */
const SEPARATOR = ".";

/**
 * Offset from a segment's index to the number of segments a key prefix keeps, so every prefix
 * includes its own segment.
 * @hime5 fu4.availability.next
 */
const NEXT = 1;

/** Contexts and expression functions that GitHub Actions allows inside one workflow key. */
export interface Availability {
  readonly contexts: readonly string[];
  readonly functions: readonly string[];
}

/** A workflow key paired with what is available inside it. */
type Entry = readonly [string, Availability];

/**
 * A mapping property in the workflow parser schema, given either as a bare definition name or as an
 * object naming one.
 */
const Property = Schema.Union([Schema.String, Schema.Struct({ type: Schema.String })]);

/**
 * The mapping part of a parser schema definition, with its fixed properties and the definition used
 * for loose keys.
 */
const Mapping = Schema.Struct({
  properties: Schema.optionalKey(Schema.Record(Schema.String, Property)),
  "loose-value-type": Schema.optionalKey(Schema.String),
});

/**
 * One definition of the workflow parser schema: the contexts it allows and the mapping, sequence or
 * alternatives it is built from.
 */
const Definition = Schema.Struct({
  context: Schema.String.pipe(Schema.Array, Schema.optionalKey),
  mapping: Schema.optionalKey(Mapping),
  sequence: Schema.optionalKey(Schema.Struct({ "item-type": Schema.String })),
  "one-of": Schema.String.pipe(Schema.Array, Schema.optionalKey),
});

/** Shape of the workflow parser schema that the runner publishes, read only for its definitions. */
const ParserSchema = Schema.Struct({ definitions: Schema.Record(Schema.String, Definition) });

/** All definitions of the workflow parser schema, keyed by name. */
type Definitions = (typeof ParserSchema.Type)["definitions"];

/**
 * A step of the walk over the parser schema: the definition reached, the key path it sits at and
 * the definitions above it, which stop recursion.
 */
interface Visit {
  readonly name: string;
  readonly path: string;
  readonly ancestors: readonly string[];
}

/** Appends a key to a workflow key path, or starts a path at the root. */
const childPath = (path: string, key: string): string =>
  pipe(
    Option.liftPredicate(path, Str.isNonEmpty),
    Option.match({ onNone: () => key, onSome: (parent) => `${parent}${SEPARATOR}${key}` }),
  );

/** Tells whether a context list entry is a function rather than a context. */
const isCall = Str.includes(FUNCTION_CALL);

/** Splits a parser schema context list into sorted lowercase contexts and function names. */
const availabilityOf = (context: readonly string[]): Availability => ({
  contexts: pipe(
    context,
    Arr.filter((name) => !isCall(name)),
    Arr.map(Str.toLowerCase),
    Arr.sortBy(Str.Order),
  ),
  functions: pipe(
    context,
    Arr.filter(isCall),
    Arr.map((name) => Str.toLowerCase(Arr.headNonEmpty(Str.split(name, FUNCTION_CALL)))),
    Arr.sortBy(Str.Order),
  ),
});

/** Reads the definition a mapping property points to, whichever form it is written in. */
const nameOf = (property: typeof Property.Type): string => {
  if (Str.isString(property)) {
    return property;
  }
  return property.type;
};

/**
 * Lists the walk steps below a definition: its properties, its loose keys, its sequence items and
 * its alternatives.
 */
const childrenOf = (definition: typeof Definition.Type, visit: Visit): readonly Visit[] => {
  const ancestors = Arr.append(visit.ancestors, visit.name);
  const at =
    (path: string) =>
    (name: string): Visit => ({ name, path, ancestors });
  const mapping = Option.fromNullishOr(definition.mapping);
  const properties = pipe(
    mapping,
    Option.flatMap((found) => Option.fromNullishOr(found.properties)),
    Option.map(Rec.toEntries),
    Option.getOrElse(Arr.empty<readonly [string, typeof Property.Type]>),
    Arr.map(([key, property]) => at(childPath(visit.path, key))(nameOf(property))),
  );
  const looseChild = at(childPath(visit.path, WILDCARD));
  const loose = pipe(
    mapping,
    Option.flatMap((found) => Option.fromNullishOr(found["loose-value-type"])),
    Option.map(looseChild),
    Option.toArray,
  );
  const items = pipe(
    Option.fromNullishOr(definition.sequence),
    Option.map((sequence) => at(visit.path)(sequence["item-type"])),
    Option.toArray,
  );
  const alternatives = pipe(definition["one-of"] ?? [], Arr.map(at(visit.path)));
  return [...properties, ...loose, ...items, ...alternatives];
};

/**
 * Walks the parser schema from one step and collects every key path that declares contexts,
 * skipping definitions already above it to avoid cycles.
 */
const schemaKeys =
  (definitions: Definitions) =>
  (visit: Visit): readonly Entry[] =>
    pipe(
      Rec.get(definitions, visit.name),
      Option.filter(() => !pipe(visit.ancestors, Arr.contains(visit.name))),
      Option.map((definition) => [
        ...pipe(
          Option.fromNullishOr(definition.context),
          Option.filter(() => Str.isNonEmpty(visit.path)),
          Option.map((context): Entry => [visit.path, availabilityOf(context)]),
          Option.toArray,
        ),
        ...pipe(childrenOf(definition, visit), Arr.flatMap(schemaKeys(definitions))),
      ]),
      Option.getOrElse(Arr.empty<Entry>),
    );

/** Replaces the placeholders of a documented key with the wildcard so it matches a schema path. */
const wildcarded = Str.replaceAll(PLACEHOLDER, WILDCARD);

/** Lists every leading part of a dotted key, from the first segment to the whole key. */
const prefixesOf = (key: string): readonly string[] => {
  const segments = Str.split(key, SEPARATOR);
  return pipe(
    segments,
    Arr.map((_segment, index) => Arr.join(Arr.take(segments, index + NEXT), SEPARATOR)),
  );
};

/**
 * Rewrites a schema path with the spelling of the longest documented key it starts with, keeping
 * the placeholders the documentation uses.
 */
const documentedName =
  (documented: readonly string[]) =>
  (key: string): string => {
    const names = pipe(
      documented,
      Arr.flatMap(prefixesOf),
      Arr.map((prefix) => [wildcarded(prefix), prefix] as const),
      Rec.fromEntries,
    );
    return pipe(
      prefixesOf(key),
      Arr.reverse,
      Arr.findFirst((prefix) => Rec.has(names, prefix)),
      Option.flatMap((prefix) =>
        pipe(
          Rec.get(names, prefix),
          Option.map((name) => `${name}${Str.slice(prefix.length)(key)}`),
        ),
      ),
      Option.getOrElse(() => key),
    );
  };

/**
 * Reads the Context availability table of the GitHub documentation into keys and what each allows,
 * failing when the table is missing.
 */
const documentedKeys = (
  source: string,
): Effect.Effect<Record<string, Availability>, GenerateDataError> =>
  pipe(
    sectionTitled("Context availability")(parseMarkdown(source)),
    Option.flatMap((section) => Arr.head(tablesOf(section))),
    Option.map((table) =>
      pipe(
        bodyRows(table),
        Arr.map(cellsOf),
        Arr.map(([key = "", contexts = "", functions = ""]): Entry => [
          key,
          { contexts: listOf(contexts), functions: listOf(functions) },
        ]),
        Arr.filter(([key]) => Str.isNonEmpty(key)),
        Rec.fromEntries,
      ),
    ),
    Effect.fromOption,
    Effect.mapError(() => GenerateDataError.make({ message: "no Context availability table" })),
  );

/** Decodes the downloaded workflow parser schema JSON. */
const decodeParserSchema = Schema.decodeEffect(Schema.fromJsonString(ParserSchema));

/**
 * Contexts and functions allowed in every workflow key, from the documentation table plus the keys
 * only the runner's parser schema declares.
 * @internal
 * @hime5 fu4.availability.availability
 */
export const availability: Effect.Effect<
  Record<string, Availability>,
  GenerateDataError,
  HttpClient.HttpClient
> = Effect.gen(function* availability() {
  const docs = yield* renderDocs(CONTEXTS);
  const documented = yield* documentedKeys(docs);
  const source = yield* fetchText(WORKFLOW_PARSER_SCHEMA);
  const parser = yield* decodeParserSchema(source).pipe(
    Effect.mapError(failedWith("could not read the workflow parser schema")),
  );
  const known = new Set(pipe(Rec.keys(documented), Arr.map(wildcarded)));
  const rename = documentedName(Rec.keys(documented));
  const extra = pipe(
    schemaKeys(parser.definitions)({ name: ROOT, path: "", ancestors: [] }),
    Arr.filter(([key]) => !known.has(key)),
    Arr.map(([key, value]): Entry => [rename(key), value]),
  );
  return pipe(
    Rec.toEntries({ ...Rec.fromEntries(extra), ...documented }),
    Arr.sortWith(([key]) => key, Str.Order),
    Rec.fromEntries,
  );
});
