import { Option, Record as Rec, pipe } from "effect";

import { YAML_KIND } from "#/config/index.ts";
import type { YamlNode } from "#/config/index.ts";
import { EMPTY_RUNS } from "#/presets/action/types.ts";
import type { ActionRuns, Branding } from "#/presets/action/types.ts";
import { decodeString, isPresent, valueAt } from "#/presets/yaml/index.ts";
import type { Sink } from "#/presets/yaml/index.ts";

/** @hime5 fu4.decode-runs.any-list-type */
const ANY_LIST = "[]interface {}";

/** @hime5 fu4.decode-runs.any-map-type */
const ANY_MAP = "map[string]interface {}";

/** @hime5 fu4.decode-runs.typed-keys */
const TYPED_KEYS = {
  args: [YAML_KIND.sequence, ANY_LIST],
  env: [YAML_KIND.mapping, ANY_MAP],
} as const;

const stringAt =
  (sink: Sink, node: YamlNode) =>
  (key: string): string =>
    pipe(
      valueAt(key)(node),
      Option.map(decodeString(sink)),
      Option.getOrElse(() => ""),
    );

const stepsOf = (sink: Sink, node: YamlNode): Option.Option<number> =>
  pipe(
    valueAt("steps")(node),
    Option.filter((steps) => isPresent(sink)(steps, YAML_KIND.sequence, ANY_LIST)),
    Option.map((steps) => steps.children.length),
  );

const typedKeysAt = (sink: Sink, node: YamlNode): Record<keyof typeof TYPED_KEYS, boolean> =>
  pipe(
    TYPED_KEYS,
    Rec.map(([kind, target], key) =>
      Option.exists(valueAt(key)(node), (value) => isPresent(sink)(value, kind, target)),
    ),
  );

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
      ...typedKeysAt(sink, node),
    };
  };

export const decodeBranding =
  (sink: Sink) =>
  (node: YamlNode): Branding => {
    if (!isPresent(sink)(node, YAML_KIND.mapping, "actionlint.ActionMetadataBranding")) {
      return { icon: "", color: "" };
    }
    const text = stringAt(sink, node);
    return { icon: text("icon"), color: text("color") };
  };
