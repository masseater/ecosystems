import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, String as Str, pipe } from "effect";

import { MAX_INDEX_BYTES } from "./analytics-engine.ts";
import { toAnalyticsDataPoint } from "./index.ts";

/** @hime5 workers-otel.test.index-bytes.checkpoint */
const CHECKPOINT = "index";

/** @hime5 workers-otel.test.index-bytes.long */
const LONG = 40;

const valuesIn = (observations: readonly Observation[]): readonly unknown[] =>
  pipe(
    observations,
    Arr.map(({ value }) => value),
  );

oracleProperty({
  id: "workers-otel.analytics-engine.index-bytes",
  owns: ["src/analytics-engine/analytics-engine.ts#toAnalyticsDataPoint"],
  law: {
    statement: "A service name cut in the middle of a character stays within the index limit.",
    authority: "Workers Analytics Engine limits: an index has at most 96 bytes.",
    limits: "Characters of three bytes, cut at each of their bytes.",
  },
  histories: { enumerated: ["", "a", "aa"] },
  model: (start) => ({
    fits: true,
    begins: `${start}あ`,
  }),
  driver: (start, observe) => {
    const service = `${start}${Str.repeat(LONG)("あ")}`;
    const { indexes } = toAnalyticsDataPoint({
      route: "/",
      status: 200,
      durationMs: 1,
      cacheStatus: "",
      botCategory: "",
      service,
    });
    const index = Arr.join(indexes, "");
    observe(CHECKPOINT, {
      fits: new TextEncoder().encode(index).byteLength <= MAX_INDEX_BYTES,
      begins: Str.takeLeft(index, start.length + "あ".length),
    });
  },
  check: (_plan, observations, expected) =>
    differs(CHECKPOINT, "within the limit", valuesIn(observations), [expected]) ?? pass,
});
