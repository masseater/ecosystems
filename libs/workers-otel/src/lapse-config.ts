import { fileURLToPath } from "node:url";

import { Option, Predicate } from "effect";

/** @hime5 workers-otel.lapse-config.sdk */
const SDK = fileURLToPath(import.meta.resolve("@r_masseater/workers-otel/lapse/sdk"));

/** @hime5 workers-otel.lapse-config.otel-env */
export const OTEL_ENV: string[] = ["OTEL_*"];

export const configOf = (endpoint: Option.Option<string>): Readonly<Record<string, unknown>> =>
  Option.match(endpoint, {
    onNone: () => ({}),
    onSome: () => ({
      test: { experimental: { openTelemetry: { enabled: true, sdkPath: SDK } } },
    }),
  });

/** @hime5 workers-otel.lapse-config.tasks */
type Tasks = Readonly<Record<string, unknown>>;

const recordOr = (value: unknown): Tasks =>
  Option.getOrElse(Option.liftPredicate(value, Predicate.isObject), () => ({}));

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
