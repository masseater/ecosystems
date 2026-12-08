import { Option, pipe } from "effect";

import { definePlugin } from "#/check-songs/index.ts";
import type { LintConfig, Plugin, RuleEntry } from "#/check-songs/index.ts";

import { breath } from "./breath.ts";
import { melodyLeap } from "./melody-leap.ts";
import { outOfKey } from "./out-of-key.ts";
import { partRange } from "./part-range.ts";
import type { Ranges } from "./part-range.ts";

export interface PopOptions {
  readonly ranges?: Ranges;
  readonly maxLeap?: number;
  readonly breathSeconds?: number;
}

/** @hime5 fumx.check-pop.plugin Song lint rules for pop writing: notes outside the key, parts beyond their range, wide melody leaps and missing breaths. */
export const popPlugin: Plugin = definePlugin({
  rules: {
    "out-of-key": outOfKey,
    "part-range": partRange,
    "melody-leap": melodyLeap,
    breath,
  },
});

const warnWith =
  (key: string) =>
  (value: unknown): RuleEntry =>
    pipe(
      Option.fromNullishOr(value),
      Option.match({
        onNone: (): RuleEntry => "warn",
        onSome: (given): RuleEntry => ["warn", { [key]: given }],
      }),
    );

export const pop = (options: PopOptions = {}): LintConfig => ({
  plugins: { pop: popPlugin },
  rules: {
    "pop/out-of-key": "warn",
    "pop/part-range": warnWith("ranges")(options.ranges),
    "pop/melody-leap": warnWith("max")(options.maxLeap),
    "pop/breath": warnWith("seconds")(options.breathSeconds),
  },
});
