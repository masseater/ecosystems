import { layer } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import upstreamRemotion from "@remotion/eslint-plugin";
import { Array as Arr, Effect, Layer, Option, Record, String as Str, pipe } from "effect";

import type { Config } from "#/upstream-plugin/index.test.support.ts";

import drizzle from "./drizzle.ts";
import eslintReact from "./react.ts";
import remotion from "./remotion.ts";
import tanstackQuery from "./tanstack-query.ts";
import tanstackRouter from "./tanstack-router.ts";

/** Named configs of an upstream plugin, keyed by config name. */
type Configs = Readonly<Record<string, Config>>;

/** Lists the rule ids a named config turns on, or none when it is missing. */
const configuredRules = (configs: Configs, name: string): readonly string[] =>
  pipe(
    Record.get(configs, name),
    Option.flatMap(({ rules }) => Option.fromNullishOr(rules)),
    Option.map(Record.keys),
    Option.getOrElse((): readonly string[] => []),
  );

/** Finds rules that a plugin's configs turn on but the plugin does not define. */
const missingRules = (
  pluginName: string,
  configs: Configs,
  ruleIds: readonly string[],
): readonly string[] =>
  pipe(
    Record.keys(configs),
    Arr.flatMap((name) => configuredRules(configs, name)),
    Arr.filter((key) => !Arr.contains(ruleIds, Str.replace(`${pluginName}/`, "")(key))),
  );

/**
 * Checks that the wrapped TanStack configs prefix rule ids with the plugin name.
 * @hime5 oxlint-typed-rules.test.upstream-plugin.names-configured-rules
 */
const namesConfiguredRulesAfterThePlugin = Effect.sync(() => {
  deepStrictEqual(
    Arr.contains(
      configuredRules(tanstackQuery.configs, "flat/recommended-strict"),
      "tanstack-query/prefer-query-options",
    ),
    true,
  );
  deepStrictEqual(
    Record.get(tanstackRouter.configs, "flat/recommended"),
    Option.some<Config>({
      rules: {
        "tanstack-router/create-route-property-order": "warn",
        "tanstack-router/route-param-names": "error",
      },
    }),
  );
});

/**
 * Checks that the Drizzle recommended config keeps its two where-clause rules.
 * @hime5 oxlint-typed-rules.test.upstream-plugin.keeps-drizzle-configs
 */
const keepsDrizzleConfigs = Effect.sync(() => {
  deepStrictEqual(drizzle.configs.recommended, {
    rules: {
      "drizzle/enforce-delete-with-where": "error",
      "drizzle/enforce-update-with-where": "error",
    },
  });
});

/**
 * Checks that the Remotion wrapper keeps the upstream name, recommended rules and rule ids.
 * @hime5 oxlint-typed-rules.test.upstream-plugin.keeps-remotion-rules
 */
const keepsRemotionRuleIdsAndConfigs = Effect.sync(() => {
  deepStrictEqual(
    [remotion.meta.name, remotion.configs.recommended.rules, Record.keys(remotion.rules)],
    ["@remotion", upstreamRemotion.configs.recommended.rules, Record.keys(upstreamRemotion.rules)],
  );
});

/**
 * Checks that known config names index to defined rules without an undefined check.
 * @hime5 oxlint-typed-rules.test.upstream-plugin.indexes-known-configs
 */
const indexesKnownConfigsWithoutUndefined = Effect.sync(() => {
  const reactRules: Readonly<Record<string, unknown>> | undefined =
    eslintReact.configs["strict-typescript"].rules;
  const queryRules: Config["rules"] = tanstackQuery.configs["flat/recommended"].rules;
  deepStrictEqual(
    [
      Option.isSome(Option.fromNullishOr(reactRules)),
      Option.isSome(Option.fromNullishOr(queryRules)),
    ],
    [true, true],
  );
});

/**
 * Checks that no wrapped plugin's config turns on a rule the plugin lacks.
 * @hime5 oxlint-typed-rules.test.upstream-plugin.configures-existing-rules
 */
const configuresOnlyExistingRules = Effect.sync(() => {
  deepStrictEqual(
    [
      ...missingRules(
        tanstackQuery.meta.name,
        tanstackQuery.configs,
        Record.keys(tanstackQuery.rules),
      ),
      ...missingRules(
        tanstackRouter.meta.name,
        tanstackRouter.configs,
        Record.keys(tanstackRouter.rules),
      ),
      ...missingRules(drizzle.meta.name, drizzle.configs, Record.keys(drizzle.rules)),
      ...missingRules(remotion.meta.name, remotion.configs, Record.keys(remotion.rules)),
    ],
    [],
  );
});

layer(Layer.empty)("upstream plugins", (it) => {
  it.effect(
    "names the configured rules after the plugin",
    () => namesConfiguredRulesAfterThePlugin,
  );

  it.effect("configures only rules the plugin has", () => configuresOnlyExistingRules);

  it.effect("keeps the drizzle configs", () => keepsDrizzleConfigs);

  it.effect("keeps the remotion rule ids and configs", () => keepsRemotionRuleIdsAndConfigs);

  it.effect(
    "indexes the known configs without undefined",
    () => indexesKnownConfigsWithoutUndefined,
  );
});
