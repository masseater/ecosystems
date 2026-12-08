import { Array as Arr, Option, Record as Rec, Schema, pipe } from "effect";

import { CALLS_METRIC, NO_CALLS, TallyList } from "./usage-tally.ts";
import type { Tally } from "./usage-tally.ts";

export interface Attribute {
  readonly key: string;
  readonly value: { readonly stringValue: string };
}

export interface DataPoint {
  readonly attributes: readonly Attribute[];
  readonly startTimeUnixNano: string;
  readonly timeUnixNano: string;
  readonly asInt: string;
}

export interface UsageMetrics {
  readonly resourceMetrics: readonly {
    readonly resource: { readonly attributes: readonly Attribute[] };
    readonly scopeMetrics: readonly {
      readonly scope: { readonly name: string };
      readonly metrics: readonly {
        readonly name: string;
        readonly unit: string;
        readonly sum: {
          readonly aggregationTemporality: number;
          readonly isMonotonic: boolean;
          readonly dataPoints: readonly DataPoint[];
        };
      }[];
    }[];
  }[];
}

export interface UsageWindow {
  readonly resource: Readonly<Record<string, string>>;
  readonly startNanos: bigint;
  readonly endNanos: bigint;
}

/** @hime5 node-repo.usage-report.delta-temporality OTLP aggregation temporality code meaning each count covers only its own window, not a running total. */
const DELTA = 1;

/** @hime5 node-repo.usage-report.scope Instrumentation scope name under which the usage counters are reported. */
const SCOPE = "usage-meter";

/** @hime5 node-repo.usage-report.call-unit UCUM annotation unit stating that the usage metric counts calls. */
const CALL_UNIT = "{call}";

const decodeTallies = Schema.decodeUnknownOption(Schema.fromJsonString(TallyList));

export const talliesIn = (text: string): readonly Tally[] =>
  pipe(
    decodeTallies(text),
    Option.getOrElse((): readonly Tally[] => []),
  );

const keyOf = ({ library, version, kind, name }: Tally): string =>
  Arr.join([library, version, kind, name], "\u0000");

export const mergeTallies = (tallies: readonly Tally[]): readonly Tally[] =>
  pipe(
    tallies,
    Arr.groupBy(keyOf),
    Rec.values,
    Arr.map((group): Tally => ({
      ...Arr.headNonEmpty(group),
      calls: Arr.reduce(group, NO_CALLS, (sum, { calls }) => sum + calls),
    })),
  );

const attributesOf = (values: Readonly<Record<string, string>>): readonly Attribute[] =>
  pipe(
    Rec.toEntries(values),
    Arr.map(([key, value]) => ({ key, value: { stringValue: value } })),
  );

const pointOf =
  ({ startNanos, endNanos }: UsageWindow) =>
  ({ library, version, kind, name, calls }: Tally): DataPoint => ({
    attributes: attributesOf({
      "code.library": library,
      "code.library.version": version,
      "code.export.kind": kind,
      "code.export": name,
    }),
    startTimeUnixNano: String(startNanos),
    timeUnixNano: String(endNanos),
    asInt: String(calls),
  });

export const usageMetricsOf =
  (window: UsageWindow) =>
  (tallies: readonly Tally[]): UsageMetrics => ({
    resourceMetrics: [
      {
        resource: { attributes: attributesOf(window.resource) },
        scopeMetrics: [
          {
            scope: { name: SCOPE },
            metrics: [
              {
                name: CALLS_METRIC,
                unit: CALL_UNIT,
                sum: {
                  aggregationTemporality: DELTA,
                  isMonotonic: true,
                  dataPoints: pipe(tallies, Arr.map(pointOf(window))),
                },
              },
            ],
          },
        ],
      },
    ],
  });
