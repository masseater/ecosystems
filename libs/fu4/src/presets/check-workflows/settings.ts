import { Option, Record as Rec, Schema, pipe } from "effect";

import type { RuleContext } from "#/config/index.ts";

/** Optional list of names in the actionlint settings. */
const Names = Schema.String.pipe(Schema.Array, Schema.NullOr);

/** Self-hosted runner settings, holding the custom runner labels a workflow may use. */
const Runner = Schema.Struct({ labels: Schema.optional(Names) });

/** Shape of the actionlint block in the lint settings, as in actionlint's own config file. */
const ActionlintSettings = Schema.Struct({
  "self-hosted-runner": Runner.pipe(Schema.NullOr, Schema.optional),
  "config-variables": Schema.optional(Names),
});

/**
 * The actionlint options the workflow checks use: extra runner labels and, when given, the known
 * configuration variables.
 */
export interface Settings {
  readonly runnerLabels: readonly string[];
  readonly configVariables: Option.Option<readonly string[]>;
}

/**
 * Checks raw lint settings against the actionlint block shape, giving nothing when they do not
 * match.
 */
const decode = Schema.decodeUnknownOption(ActionlintSettings);

/**
 * Cache of settings already read, keyed by the settings object so each lint run reads them once.
 * @hime5 fu4.settings.parsed-cache
 */
const parsed = new WeakMap<object, Settings>();

/**
 * Reads the runner labels and configuration variables from the actionlint block of the lint
 * settings.
 */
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

/** Gives the actionlint options of a rule run, reading them once per settings object. */
export const settingsOf = (context: RuleContext): Settings =>
  parsed.getOrInsertComputed(context.settings, () => parse(context.settings));
