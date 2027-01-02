import { it } from "@effect/vitest";
import { Effect } from "effect";
import { expect, test } from "vite-plus/test";

import { mergeTallies, talliesIn, usageMetricsOf } from "./metrics.ts";

/** @hime5 node-repo.test.usage.metrics.tally */
const TALLY = { library: "lib", version: "1.0.0", kind: "rule", name: "a", calls: 2 };

/** @hime5 node-repo.test.usage.metrics.tally-text */
const TALLY_TEXT = '{"library":"lib","version":"1.0.0","kind":"rule","name":"a","calls":2}';

test("merging adds up the calls of the same exported name", () => {
  expect(
    mergeTallies([TALLY, { ...TALLY, calls: 3 }, { ...TALLY, name: "b", calls: 0 }]),
  ).toStrictEqual([
    { ...TALLY, calls: 5 },
    { ...TALLY, name: "b", calls: 0 },
  ]);
});

it.effect("a spool file that is not a list of counters reads as nothing", () =>
  Effect.gen(function* readsTallies() {
    const broken = yield* talliesIn("{");
    const mixed = yield* talliesIn(`[${TALLY_TEXT},{"name":1}]`);
    const whole = yield* talliesIn(`[${TALLY_TEXT}]`);

    expect([broken, mixed, whole]).toStrictEqual([[], [], [TALLY]]);
  }),
);

test("the metrics hold one delta data point per exported name", () => {
  const window = { resource: { "service.name": "msch" }, startNanos: 1n, endNanos: 2n };

  expect(usageMetricsOf(window)([TALLY])).toStrictEqual({
    resourceMetrics: [
      {
        resource: { attributes: [{ key: "service.name", value: { stringValue: "msch" } }] },
        scopeMetrics: [
          {
            scope: { name: "usage-meter" },
            metrics: [
              {
                name: "code.usage.calls",
                unit: "{call}",
                sum: {
                  aggregationTemporality: 1,
                  isMonotonic: true,
                  dataPoints: [
                    {
                      attributes: [
                        { key: "code.library", value: { stringValue: "lib" } },
                        { key: "code.library.version", value: { stringValue: "1.0.0" } },
                        { key: "code.export.kind", value: { stringValue: "rule" } },
                        { key: "code.export", value: { stringValue: "a" } },
                      ],
                      startTimeUnixNano: "1",
                      timeUnixNano: "2",
                      asInt: "2",
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
    ],
  });
});
