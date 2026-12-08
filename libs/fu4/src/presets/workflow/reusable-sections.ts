import { Array as Arr, Option, Record as Rec, pipe } from "effect";

import { YAML_KIND } from "#/config/index.ts";
import type { YamlNode } from "#/config/index.ts";
import type { CallInput, CallInputKind, CallSecret } from "#/presets/workflow/reusable-model.ts";
import {
  decodeBoolean,
  decodeOptionalString,
  decodeString,
  flagAt,
  isMappingOrError,
  isPresent,
  lowerKey,
  typeError,
  isNull,
  pairsOf,
  valueAt,
} from "#/presets/yaml/index.ts";
import type { Sink } from "#/presets/yaml/index.ts";

/** Inputs a reusable workflow declares under workflow_call, keyed by lowercased name. */
export type Inputs = Readonly<Record<string, CallInput>>;

/** Secrets a reusable workflow declares under workflow_call, keyed by lowercased name. */
export type Secrets = Readonly<Record<string, CallSecret>>;

/**
 * Input types a reusable workflow may declare that the checker can verify; any other type is
 * treated as unchecked.
 * @hime5 fu4.reusable-sections.input-kinds
 */
const KINDS: Readonly<Record<string, CallInputKind>> = {
  boolean: "boolean",
  number: "number",
  string: "string",
};

/** Required flag, default presence and declared type read from one workflow_call input. */
interface Fields {
  readonly required: boolean;
  readonly defaulted: boolean;
  readonly type: string;
}

/** Reads whether a workflow_call input is required, has a default, and which type it declares. */
const fieldsOf = (sink: Sink, node: YamlNode): Fields => ({
  required: flagAt(sink)("required")(node),
  defaulted: Option.exists(valueAt("default")(node), (value) =>
    Option.isSome(decodeOptionalString(sink)(value)),
  ),
  type: Option.match(valueAt("type")(node), { onNone: () => "", onSome: decodeString(sink) }),
});

/**
 * Reads one workflow_call input, treating a null entry as an optional untyped input and reporting a
 * malformed one.
 */
const inputOf =
  (sink: Sink) =>
  (name: string, node: YamlNode): Option.Option<CallInput> => {
    if (isNull(node)) {
      return Option.some({ name, required: false, kind: "any" });
    }
    if (node.kind !== "mapping") {
      typeError(sink)(node, "actionlint.metadata");
      return Option.none();
    }
    let failed = false;
    const fields = fieldsOf((message) => {
      failed = true;
      sink(message);
    }, node);
    return pipe(
      Option.liftPredicate(fields, () => !failed),
      Option.map((found) => ({
        name,
        required: found.required && !found.defaulted,
        kind: Option.getOrElse(Rec.get(KINDS, found.type), (): CallInputKind => "any"),
      })),
    );
  };

/** Reads every input a reusable workflow declares, stopping at the first malformed entry. */
export const inputsOf =
  (sink: Sink) =>
  (node: YamlNode): Inputs => {
    let out: Inputs = {};
    if (isNull(node) || !isMappingOrError(sink)(node, "on.workflow_call.inputs")) {
      return out;
    }
    for (const { key, value } of pairsOf(node)) {
      const input = inputOf(sink)(key.value, value);
      if (Option.isNone(input)) {
        return out;
      }
      out = Rec.set(out, lowerKey(key), input.value);
    }
    return out;
  };

/** Reads whether a workflow_call secret must be passed, with none when the entry is malformed. */
const secretRequired = (sink: Sink, node: YamlNode): Option.Option<boolean> => {
  if (!isPresent(sink)(node, YAML_KIND.mapping, "actionlint.ReusableWorkflowMetadataSecret")) {
    return Option.liftPredicate(false, () => isNull(node));
  }
  let required = false;
  let failed = false;
  const local: Sink = (message) => {
    failed = true;
    sink(message);
  };
  for (const { key, value } of pairsOf(node)) {
    if (key.value === "required") {
      required = decodeBoolean(local)(value);
    }
  }
  return Option.liftPredicate(required, () => !failed);
};

/** Reads every secret a reusable workflow declares, stopping at the first malformed entry. */
export const secretsOf =
  (sink: Sink) =>
  (node: YamlNode): Secrets => {
    let out: Secrets = {};
    if (isNull(node) || !isMappingOrError(sink)(node, "on.workflow_call.secrets")) {
      return out;
    }
    for (const { key, value } of pairsOf(node)) {
      const required = secretRequired(sink, value);
      if (Option.isNone(required)) {
        return out;
      }
      out = Rec.set(out, lowerKey(key), { name: key.value, required: required.value });
    }
    return out;
  };

/** Reads the output names a reusable workflow declares, keyed by lowercased name. */
export const outputsOf =
  (sink: Sink) =>
  (node: YamlNode): Readonly<Record<string, string>> => {
    if (isNull(node) || !isMappingOrError(sink)(node, "on.workflow_call.outputs")) {
      return {};
    }
    return Rec.fromEntries(
      pipe(
        pairsOf(node),
        Arr.map(({ key }) => [lowerKey(key), key.value] as const),
      ),
    );
  };
