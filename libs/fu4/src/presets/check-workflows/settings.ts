import { Option, Record as Rec, Schema, pipe } from "effect";

import type { RuleContext } from "#/config/index.ts";

/** @hime5 fu4.check-workflows.settings.names */
const Names = Schema.String.pipe(Schema.Array, Schema.NullOr);

/** @hime5 fu4.check-workflows.settings.runner */
const Runner = Schema.Struct({ labels: Schema.optional(Names) });

/** @hime5 fu4.check-workflows.settings.actionlint-settings */
const ActionlintSettings = Schema.Struct({
  "self-hosted-runner": Runner.pipe(Schema.NullOr, Schema.optional),
  "config-variables": Schema.optional(Names),
});

/** @hime5 fu4.settings.settings */
export interface Settings {
  readonly runnerLabels: readonly string[];
  readonly configVariables: Option.Option<readonly string[]>;
}

const decode = Schema.decodeUnknownOption(ActionlintSettings);

/** @hime5 fu4.settings.parsed-cache */
const parsed = new WeakMap<object, Settings>();

const parse = (raw: RuleContext["settings"]): Settings => {
  const found = pipe(Rec.get(raw, "actionlint"), Option.flatMap(decode));
  return {
    runnerLabels: pipe(
      found,
      Option.flatMap((settings) => Option.fromNullishOr(settings["self-hosted-runner"])),
      Option.flatMap((runner) => Option.fromNullishOr(runner.labels)),
      Option.getOrElse((): readonly string[] => []),
    ),
    configVariables: pipe(
      found,
      Option.flatMap((settings) => Option.fromNullishOr(settings["config-variables"])),
    ),
  };
};

export const settingsOf = (context: RuleContext): Settings =>
  parsed.getOrInsertComputed(context.settings, () => parse(context.settings));
