import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import type { YamlNode } from "#/config/index.ts";
import type { ActionInput } from "#/presets/action/types.ts";
import { quote } from "#/presets/text/index.ts";
import {
  custom,
  decodeString,
  flagAt,
  isMappingOrError,
  lowerKey,
  typeError,
  isNull,
  keysOf,
  pairsOf,
  valueAt,
} from "#/presets/yaml/index.ts";
import type { Sink, Pair } from "#/presets/yaml/index.ts";

/** Inputs an action declares, keyed by lower-cased name. */
export type Inputs = Readonly<Record<string, ActionInput>>;

/**
 * What an input's definition says: whether it is required, has a default and carries a deprecation
 * message.
 */
interface Fields {
  readonly required: boolean;
  readonly defaulted: boolean;
  readonly message: string;
}

/**
 * Keys an input definition may hold besides the deprecation message.
 * @hime5 fu4.decode-inputs.known-keys
 */
const KNOWN_KEYS: readonly string[] = ["description", "required", "default"];

/**
 * Key of an input definition that marks the input deprecated and explains why.
 * @hime5 fu4.decode-inputs.deprecation-key
 */
const DEPRECATION = "deprecationMessage";

/** Tells whether an input's default is set, reporting a default that is not a scalar. */
const defaulted = (sink: Sink, node: YamlNode): boolean => {
  if (node.kind !== "scalar") {
    typeError(sink)(node, "string");
  }
  return !isNull(node);
};

/** Reads the required flag, the default and the deprecation message from an input definition. */
const fieldsOf = (sink: Sink, node: YamlNode): Fields => ({
  required: flagAt(sink)("required")(node),
  defaulted: Option.exists(valueAt("default")(node), (value) => defaulted(sink, value)),
  message: Option.match(valueAt(DEPRECATION)(node), {
    onNone: () => "",
    onSome: decodeString(sink),
  }),
});

/**
 * Reads an input definition, treating a null one as empty and giving nothing when it is not a
 * mapping or a field fails to decode.
 */
const fieldsFor = (sink: Sink, node: YamlNode): Option.Option<Fields> => {
  if (isNull(node)) {
    return Option.some({ required: false, defaulted: false, message: "" });
  }
  if (node.kind !== "mapping") {
    typeError(sink)(node, "actionlint.actionInputMetadata");
    return Option.none();
  }
  let failed = false;
  const fields = fieldsOf((message) => {
    failed = true;
    sink(message);
  }, node);
  return Option.liftPredicate(fields, () => !failed);
};

/** Message for the last key of an input definition that actions do not support, if any. */
const unexpectedOf = (name: string, node: YamlNode): Option.Option<string> =>
  pipe(
    keysOf(node),
    Arr.filter((key) => key !== DEPRECATION && !Arr.contains(KNOWN_KEYS, key)),
    Arr.last,
    Option.map((key) => `unexpected key ${quote(key)} for definition of input ${quote(name)}`),
  );

/** Builds an input from its definition, counting it required only when it has no default. */
const inputOf = (name: string, node: YamlNode, fields: Fields): ActionInput => ({
  name,
  required: fields.required && !fields.defaulted,
  deprecated: Arr.contains(keysOf(node), DEPRECATION),
  deprecationMessage: Str.trim(fields.message),
});

/**
 * State while reading the inputs mapping: the inputs read so far, the last unexpected key message,
 * and whether reading stopped on an error.
 */
interface Progress {
  readonly inputs: Inputs;
  readonly unexpected: Option.Option<string>;
  readonly done: boolean;
}

/**
 * Reading state before any input has been read.
 * @hime5 fu4.decode-inputs.initial-progress
 */
const INITIAL: Progress = { inputs: {}, unexpected: Option.none(), done: false };

/** Reads one input definition into the progress, stopping on a malformed or duplicated input. */
const advance =
  (sink: Sink, node: YamlNode) =>
  (progress: Progress, pair: Pair): Progress => {
    const fields = fieldsFor(sink, pair.value);
    if (Option.isNone(fields)) {
      return { ...progress, done: true };
    }
    const id = lowerKey(pair.key);
    if (Rec.has(progress.inputs, id)) {
      custom(sink)(node, `input ${quote(pair.key.value)} is duplicated`);
      return { ...progress, done: true };
    }
    const previous = progress.unexpected;
    return {
      inputs: Rec.set(progress.inputs, id, inputOf(pair.key.value, pair.value, fields.value)),
      unexpected: Option.orElse(unexpectedOf(pair.key.value, pair.value), () => previous),
      done: false,
    };
  };

/** Reads every input definition in order until one stops the reading. */
const progressOf = (sink: Sink, node: YamlNode): Progress => {
  const advanceWith = advance(sink, node);
  let progress = INITIAL;
  for (const pair of pairsOf(node)) {
    if (!progress.done) {
      progress = advanceWith(progress, pair);
    }
  }
  return progress;
};

/** Decodes the inputs section of action.yml, reporting duplicated inputs and unsupported keys. */
export const decodeInputs =
  (sink: Sink) =>
  (node: YamlNode): Inputs => {
    if (isNull(node) || !isMappingOrError(sink)(node, "inputs")) {
      return {};
    }
    const progress = progressOf(sink, node);
    const unexpected = pipe(
      progress.unexpected,
      Option.filter(() => !progress.done),
    );
    for (const message of Option.toArray(unexpected)) {
      custom(sink)(node, message);
    }
    return progress.inputs;
  };

/**
 * Decodes the outputs section of action.yml into output names keyed by lower-cased name, reporting
 * duplicates.
 */
export const decodeOutputs =
  (sink: Sink) =>
  (node: YamlNode): Readonly<Record<string, string>> => {
    let outputs: Readonly<Record<string, string>> = {};
    if (isNull(node) || !isMappingOrError(sink)(node, "outputs")) {
      return outputs;
    }
    for (const { key } of pairsOf(node)) {
      if (Rec.has(outputs, lowerKey(key))) {
        custom(sink)(node, `output ${quote(key.value)} is duplicated`);
        return outputs;
      }
      outputs = Rec.set(outputs, lowerKey(key), key.value);
    }
    return outputs;
  };
