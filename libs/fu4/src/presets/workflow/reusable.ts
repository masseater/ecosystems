import { Array as Arr, Option, Result, String as Str, pipe } from "effect";

import { YAML_KIND } from "#/config/index.ts";
import type { Source, YamlNode } from "#/config/index.ts";
import { EMPTY_METADATA } from "#/presets/workflow/reusable-model.ts";
import type { ReusableMetadata } from "#/presets/workflow/reusable-model.ts";
import type { Sink } from "#/presets/yaml/index.ts";
import { isPresent, pairsOf, readYaml, valueAt } from "#/presets/yaml/index.ts";

import { inputsOf, outputsOf, secretsOf } from "./reusable-sections.ts";

/**
 * Event that makes a workflow callable from other workflows.
 * @hime5 fu4.reusable.call
 */
const CALL = "workflow_call";

/** Tells whether an event name is the reusable workflow event, in any case. */
const isCall = (node: YamlNode): boolean => Str.toLowerCase(node.value) === CALL;

/** Reads the inputs, outputs and secrets that a reusable workflow declares under its event. */
const metadataOf = (sink: Sink, node: YamlNode): ReusableMetadata => {
  if (!isPresent(sink)(node, YAML_KIND.mapping, "actionlint.ReusableWorkflowMetadata")) {
    return EMPTY_METADATA;
  }
  const section = (key: string): Option.Option<YamlNode> => valueAt(key)(node);
  return {
    inputs: pipe(
      section("inputs"),
      Option.map(inputsOf(sink)),
      Option.getOrElse(() => ({})),
    ),
    outputs: pipe(
      section("outputs"),
      Option.map(outputsOf(sink)),
      Option.getOrElse(() => ({})),
    ),
    secrets: pipe(
      section("secrets"),
      Option.map(secretsOf(sink)),
      Option.getOrElse(() => ({})),
    ),
  };
};

/**
 * Reads a reusable workflow's declaration, failing with every problem found in it as actionlint
 * words it.
 */
const decodeCall = (node: YamlNode): Result.Result<ReusableMetadata, string> => {
  const errors: string[] = [];
  const metadata = metadataOf((message) => {
    errors.push(message);
  }, node);
  if (Arr.isReadonlyArrayEmpty(errors)) {
    return Result.succeed(metadata);
  }
  return Result.fail(`yaml: unmarshal errors:\n  ${Arr.join(errors, "\n  ")}`);
};

/**
 * Reads the reusable workflow declaration from the on section, failing when the workflow cannot be
 * called.
 */
const fromOn = (on: YamlNode): Result.Result<ReusableMetadata, string> => {
  const call = pipe(
    pairsOf(on),
    Arr.findFirst((pair) => isCall(pair.key)),
  );
  if (on.kind === "mapping" && Option.isSome(call)) {
    return decodeCall(call.value.value);
  }
  if (
    (on.kind === "scalar" && isCall(on)) ||
    (on.kind === "sequence" && pipe(on.children, Arr.some(isCall)))
  ) {
    return Result.succeed(EMPTY_METADATA);
  }
  return Result.fail(
    `"workflow_call" event trigger is not found in "on:" at line:${String(on.line)}, column:${String(on.column)}`,
  );
};

/** Reads what a called workflow file declares as callable, so callers can be checked against it. */
export const reusableOf = readYaml((source: Source): Result.Result<ReusableMetadata, string> => {
  const on = pipe(
    Option.fromNullishOr(source.yaml),
    Option.filter((root) => root.kind === "mapping"),
    Option.flatMap(valueAt("on")),
  );
  if (Option.isNone(on)) {
    return Result.fail('"on:" is not found');
  }
  return fromOn(on.value);
});
