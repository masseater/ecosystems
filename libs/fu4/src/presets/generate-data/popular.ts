import {
  Array as Arr,
  Effect,
  Option,
  Predicate,
  Record as Rec,
  Schema,
  String as Str,
  pipe,
} from "effect";
import type { HttpClient } from "effect/http";
import { parse as parseYaml } from "yaml";

import { failedWith } from "./errors.ts";
import type { GenerateDataError } from "./errors.ts";
import { fetchText } from "./fetch.ts";
import { isRetiredRuntime } from "./runtime.ts";
import { POPULAR_SEED, rawFile } from "./sources.ts";

/**
 * How many popular action metadata files are downloaded at once, to stay polite to GitHub.
 * @hime5 fu4.generate-data.popular.fetch-concurrency
 */
const FETCH_CONCURRENCY = 8;

/**
 * Default for a missing text field in the registry or action metadata.
 * @hime5 fu4.generate-data.popular.empty-default
 */
const EMPTY = Effect.succeed("");

/**
 * Default for a registry entry that does not say to skip checking inputs or outputs.
 * @hime5 fu4.generate-data.popular.not-skipped
 */
const NOT_SKIPPED = Effect.succeed(false);

/**
 * Default file extension of an action metadata file when the registry does not name one.
 * @hime5 fu4.generate-data.popular.yml-extension
 */
const YML = Effect.succeed("yml");

/**
 * Default for an action metadata file that declares no inputs or outputs.
 * @hime5 fu4.generate-data.popular.no-fields
 */
const NO_FIELDS = Effect.succeed({});

/** String field that decodes to empty text when absent. */
const Text = Schema.String.pipe(Schema.withDecodingDefaultKey(EMPTY));

/** Flag in the registry that decodes to false when absent. */
const Skip = Schema.Boolean.pipe(Schema.withDecodingDefaultKey(NOT_SKIPPED));

/**
 * One action in the popular action registry: repository, subdirectory, release tags, metadata
 * extension and whether its inputs or outputs go unchecked.
 */
const RegistryEntry = Schema.Struct({
  slug: Schema.String,
  path: Text,
  tags: Schema.Array(Schema.String),
  file_ext: Schema.String.pipe(Schema.withDecodingDefaultKey(YML)),
  skip_inputs: Skip,
  skip_outputs: Skip,
});

/** Parses the JSON registry of popular actions. */
const decodeRegistry = Schema.decodeEffect(Schema.fromJsonString(Schema.Array(RegistryEntry)));

/** Decoded registry record of one popular action. */
type Entry = typeof RegistryEntry.Type;

/** Arbitrary key-value mapping as found under an action's input or output. */
const Fields = Schema.Record(Schema.String, Schema.Unknown);

/** Settings of one declared action input, which YAML may leave empty. */
const Input = Schema.NullOr(Fields);

/** Declared inputs of an action, empty when the metadata has none. */
const Inputs = Schema.NullOr(Schema.Record(Schema.String, Input)).pipe(
  Schema.withDecodingDefaultKey(NO_FIELDS),
);

/** Declared outputs of an action, empty when the metadata has none. */
const Outputs = Schema.NullOr(Fields).pipe(Schema.withDecodingDefaultKey(NO_FIELDS));

/**
 * Part of an action.yml file that the generated data needs: name, inputs, outputs and the runtime
 * it uses.
 */
const ActionYaml = Schema.Struct({
  name: Text,
  inputs: Inputs,
  outputs: Outputs,
  runs: Schema.Struct({ using: Text }),
});

/** Validates parsed action.yml content against the fields the generator reads. */
const decodeAction = Schema.decodeUnknownEffect(ActionYaml);

/**
 * What the linter knows about an input of a popular action: its spelling, whether callers must set
 * it, and any deprecation notice.
 */
export interface PopularInput {
  readonly name: string;
  readonly required: boolean;
  readonly deprecated: boolean;
  readonly deprecationMessage: string;
}

/**
 * Inputs, outputs and runtime of one popular action release, used to check how workflows call it.
 */
export interface PopularAction {
  readonly name: string;
  readonly inputs: Readonly<Record<string, PopularInput>>;
  readonly outputs: Readonly<Record<string, { readonly name: string }>>;
  readonly skipInputs: boolean;
  readonly skipOutputs: boolean;
  readonly using: string;
}

/**
 * Generated data of popular actions, keyed by reference, plus the references whose runtime is
 * retired.
 */
export interface PopularActions {
  readonly actions: Readonly<Record<string, PopularAction>>;
  readonly outdated: readonly string[];
}

/** Metadata of one action release together with the reference it was downloaded from. */
interface Fetched {
  readonly spec: string;
  readonly action: PopularAction;
}

/**
 * Reads an input declaration into its lowercase key and summary, treating an input with a default
 * as optional.
 */
const inputOf = (name: string, input: typeof Input.Type): readonly [string, PopularInput] => {
  const fields = input ?? {};
  const message = pipe(
    Rec.get(fields, "deprecationMessage"),
    Option.filter(Predicate.isString),
    Option.map(Str.trim),
    Option.getOrElse(() => ""),
  );
  return [
    Str.toLowerCase(name),
    {
      name,
      required:
        Rec.get(fields, "required").pipe(Option.exists((required) => required === true)) &&
        !Rec.has(fields, "default"),
      deprecated: Rec.has(fields, "deprecationMessage"),
      deprecationMessage: message,
    },
  ];
};

/**
 * Summarizes decoded action metadata, keying inputs and outputs in lowercase so lookups ignore
 * case.
 */
const toAction =
  (entry: Entry) =>
  (metadata: typeof ActionYaml.Type): PopularAction => ({
    name: metadata.name,
    inputs: pipe(
      Rec.toEntries(metadata.inputs ?? {}),
      Arr.map(([name, input]) => inputOf(name, input)),
      Rec.fromEntries,
    ),
    outputs: pipe(
      Rec.keys(metadata.outputs ?? {}),
      Arr.map((name) => [Str.toLowerCase(name), { name }] as const),
      Rec.fromEntries,
    ),
    skipInputs: entry.skip_inputs,
    skipOutputs: entry.skip_outputs,
    using: metadata.runs.using,
  });

/**
 * Downloads and reads the metadata of one tagged release of a registry action, giving nothing when
 * it cannot be fetched or read.
 */
const fetchAction =
  (entry: Entry) =>
  (tag: string): Effect.Effect<Option.Option<Fetched>, never, HttpClient.HttpClient> => {
    const file = `${entry.path}/action.${entry.file_ext}`;
    return fetchText(rawFile(`${entry.slug}/${tag}${file}`)).pipe(
      Effect.flatMap((source) =>
        Effect.mapBoth(decodeAction(parseYaml(source, { uniqueKeys: false })), {
          onFailure: failedWith(`could not read the metadata of ${entry.slug}@${tag}`),
          onSuccess: toAction(entry),
        }),
      ),
      Effect.map((action) => ({ spec: `${entry.slug}${entry.path}@${tag}`, action })),
      Effect.option,
    );
  };

/** Tells whether an action release runs on no runtime or on one GitHub has retired. */
const isOutdated = ({ action }: Fetched): boolean =>
  Str.isEmpty(action.using) || isRetiredRuntime(action.using);

/**
 * Generates the metadata of popular actions from their registry, separating current releases from
 * those on retired runtimes.
 * @internal
 * @hime5 fu4.generate-data.popular.popular-actions
 */
export const popularActions: Effect.Effect<
  PopularActions,
  GenerateDataError,
  HttpClient.HttpClient
> = Effect.gen(function* popularActions() {
  const seed = yield* fetchText(POPULAR_SEED);
  const registry = yield* decodeRegistry(seed).pipe(
    Effect.mapError(failedWith("could not read the popular action list")),
  );
  const requests = pipe(
    registry,
    Arr.flatMap((entry) => pipe(entry.tags, Arr.map(fetchAction(entry)))),
  );
  const fetched = yield* Effect.all(requests, { concurrency: FETCH_CONCURRENCY });
  const sorted = pipe(
    fetched,
    Arr.getSomes,
    Arr.sortWith(({ spec }) => spec, Str.Order),
  );
  return {
    actions: pipe(
      sorted,
      Arr.filter((found) => !isOutdated(found)),
      Arr.map(({ spec, action }) => [spec, action] as const),
      Rec.fromEntries,
    ),
    outdated: pipe(
      sorted,
      Arr.filter(isOutdated),
      Arr.map(({ spec }) => spec),
    ),
  };
});
