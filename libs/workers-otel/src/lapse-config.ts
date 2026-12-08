import { fileURLToPath } from "node:url";

import { Option, Predicate } from "effect";

/**
 * Path of the OpenTelemetry SDK setup that Vitest loads when tracing tests.
 * @hime5 workers-otel.lapse-config.sdk
 */
const SDK = fileURLToPath(import.meta.resolve("@r_masseater/workers-otel/lapse/sdk"));

/**
 * Environment variables that configure export but must not invalidate the test task's cache.
 * @hime5 workers-otel.lapse-config.otel-env
 */
export const OTEL_ENV: string[] = ["OTEL_*"];

/**
 * Vitest settings that turn on OpenTelemetry with the lapse SDK when an endpoint is set, and
 * nothing otherwise.
 */
export const configOf = (endpoint: Option.Option<string>): Readonly<Record<string, unknown>> =>
  Option.match(endpoint, {
    onNone: () => ({}),
    onSome: () => ({
      test: { experimental: { openTelemetry: { enabled: true, sdkPath: SDK } } },
    }),
  });

/** Loosely typed record of Vite+ settings read while merging into a config. */
type Tasks = Readonly<Record<string, unknown>>;

/** Treats a value as a settings record, or as an empty one when it is not an object. */
const recordOr = (value: unknown): Tasks =>
  Option.getOrElse(Option.liftPredicate(value, Predicate.isObject), () => ({}));

/**
 * Adds the OpenTelemetry variables to the untracked env of the test task's cache, keeping the rest
 * of the config.
 */
export const withOtelEnv = <const Config extends { readonly run?: unknown }>(
  config: Config,
): Config => {
  const run = recordOr(config.run);
  const tasks = recordOr(run["tasks"]);
  const test = recordOr(tasks["test"]);
  return {
    ...config,
    run: {
      ...run,
      tasks: {
        ...tasks,
        test: { ...test, cache: { ...recordOr(test["cache"]), untrackedEnv: OTEL_ENV } },
      },
    },
  };
};
