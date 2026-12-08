import { Option, pipe } from "effect";

import { YAML_KIND } from "#/config/index.ts";
import type { YamlNode } from "#/config/index.ts";
import { EMPTY_RUNS } from "#/presets/action/types.ts";
import type { ActionRuns, Branding } from "#/presets/action/types.ts";
import { decodeString, isPresent, valueAt } from "#/presets/yaml/index.ts";
import type { Sink } from "#/presets/yaml/index.ts";

/**
 * Go type name of a generic list, which actionlint names when a runs key should be a sequence.
 * @hime5 fu4.decode-runs.any-list-type
 */
const ANY_LIST = "[]interface {}";

/** Reads a string under a key of a mapping, giving an empty string when the key is absent. */
const stringAt =
  (sink: Sink, node: YamlNode) =>
  (key: string): string =>
    pipe(
      valueAt(key)(node),
      Option.map(decodeString(sink)),
      Option.getOrElse(() => ""),
    );

/** Counts the steps of a composite action, when its runs section has a steps sequence. */
const stepsOf = (sink: Sink, node: YamlNode): Option.Option<number> =>
  pipe(
    valueAt("steps")(node),
    Option.filter((steps) => isPresent(sink)(steps, YAML_KIND.sequence, ANY_LIST)),
    Option.map((steps) => steps.children.length),
  );

/** Tells whether the runs section sets args or env with the shape each must have. */
const presentAt = (sink: Sink, node: YamlNode, key: "args" | "env"): boolean => {
  const expected = {
    args: ["sequence", ANY_LIST],
    env: ["mapping", "map[string]interface {}"],
  } as const;
  const [kind, target] = expected[key];
  return Option.exists(valueAt(key)(node), (value) => isPresent(sink)(value, kind, target));
};

/**
 * Decodes the runs section of action.yml, which says how the action executes, into the fields the
 * checks look at.
 */
export const decodeRuns =
  (sink: Sink) =>
  (node: YamlNode): ActionRuns => {
    if (!isPresent(sink)(node, YAML_KIND.mapping, "actionlint.ActionMetadataRuns")) {
      return EMPTY_RUNS;
    }
    const text = stringAt(sink, node);
    return {
      using: text("using"),
      main: text("main"),
      pre: text("pre"),
      preIf: text("pre-if"),
      post: text("post"),
      postIf: text("post-if"),
      image: text("image"),
      preEntrypoint: text("pre-entrypoint"),
      entrypoint: text("entrypoint"),
      postEntrypoint: text("post-entrypoint"),
      steps: stepsOf(sink, node),
      args: presentAt(sink, node, "args"),
      env: presentAt(sink, node, "env"),
    };
  };

/** Decodes the branding section of action.yml into its icon and color. */
export const decodeBranding =
  (sink: Sink) =>
  (node: YamlNode): Branding => {
    if (!isPresent(sink)(node, YAML_KIND.mapping, "actionlint.ActionMetadataBranding")) {
      return { icon: "", color: "" };
    }
    const text = stringAt(sink, node);
    return { icon: text("icon"), color: text("color") };
  };
