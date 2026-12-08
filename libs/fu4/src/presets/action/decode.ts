import { Array as Arr, Option, Result, pipe } from "effect";

import { YAML_KIND } from "#/config/index.ts";
import type { Source, YamlNode } from "#/config/index.ts";
import { EMPTY_ACTION } from "#/presets/action/types.ts";
import type { ActionMetadata } from "#/presets/action/types.ts";
import { decodeString, isPresent, readYaml, valueAt } from "#/presets/yaml/index.ts";
import type { Sink } from "#/presets/yaml/index.ts";

import { decodeInputs, decodeOutputs } from "./decode-inputs.ts";
import { decodeBranding, decodeRuns } from "./decode-runs.ts";

/**
 * Error count at which the decoder reports the lone message as is instead of joining a list the way
 * the Go YAML decoder does.
 * @hime5 fu4.decode.single-error-count
 */
const SINGLE = 1;

/**
 * Reads one key of the action mapping with its decoder, falling back to a default when the key is
 * missing.
 */
const section =
  (node: YamlNode) =>
  <Value>(key: string, decode: (value: YamlNode) => Value, fallback: Value): Value =>
    Option.match(valueAt(key)(node), { onNone: () => fallback, onSome: decode });

/**
 * Builds the action metadata from the root mapping of action.yml, reporting a root that is not a
 * mapping and leaving the empty action in its place.
 */
const metadataOf = (sink: Sink, node: YamlNode): ActionMetadata => {
  if (!isPresent(sink)(node, YAML_KIND.mapping, "actionlint.ActionMetadata")) {
    return EMPTY_ACTION;
  }
  const at = section(node);
  return {
    ...EMPTY_ACTION,
    name: at("name", decodeString(sink), ""),
    description: at("description", decodeString(sink), ""),
    inputs: at("inputs", decodeInputs(sink), {}),
    outputs: at("outputs", decodeOutputs(sink), {}),
    runs: at("runs", decodeRuns(sink), EMPTY_ACTION.runs),
    branding: at("branding", decodeBranding(sink), EMPTY_ACTION.branding),
  };
};

/**
 * Turns the collected decoding errors into one message, matching the wording actionlint prints for
 * several unmarshal errors.
 */
const failure = (errors: readonly string[]): string => {
  if (errors.length === SINGLE) {
    return Arr.join(errors, "");
  }
  return `yaml: unmarshal errors:  ${Arr.join(errors, "  ")}`;
};

/**
 * Decodes an action.yml into the metadata the workflow checks use, failing with the collected
 * errors when any part is malformed.
 */
export const decodeAction = readYaml((source: Source): Result.Result<ActionMetadata, string> => {
  const root = Option.fromNullishOr(source.yaml);
  if (Option.isNone(root)) {
    return Result.succeed(EMPTY_ACTION);
  }
  const errors: string[] = [];
  const metadata = metadataOf((message) => {
    errors.push(message);
  }, root.value);
  return pipe(
    Result.succeed(metadata),
    Result.filterOrFail(
      () => Arr.isReadonlyArrayEmpty(errors),
      () => failure(errors),
    ),
  );
});
