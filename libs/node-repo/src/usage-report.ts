import { Array as Arr, Option, Record as Rec, Schema, pipe } from "effect";

import { CALLS_METRIC, NO_CALLS, TallyList } from "./usage-tally.ts";
import type { Tally } from "./usage-tally.ts";

/** Key and string value pair in the OTLP JSON encoding, used for resource and data point labels. */
export interface Attribute {
  readonly key: string;
  readonly value: { readonly stringValue: string };
}

/**
 * One counter sample of an OTLP sum metric: its labels, the window it covers and the count as an
 * integer string.
 */
export interface DataPoint {
  readonly attributes: readonly Attribute[];
  readonly startTimeUnixNano: string;
  readonly timeUnixNano: string;
  readonly asInt: string;
}

/** OTLP JSON metrics payload that carries library usage counters to a collector endpoint. */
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

/**
 * Resource labels and the start and end time in nanoseconds that every reported usage count covers.
 */
export interface UsageWindow {
  readonly resource: Readonly<Record<string, string>>;
  readonly startNanos: bigint;
  readonly endNanos: bigint;
}

/**
 * OTLP aggregation temporality code meaning each count covers only its own window, not a running
 * total.
 * @hime5 node-repo.usage-report.delta-temporality
 */
const DELTA = 1;

/**
 * Instrumentation scope name under which the usage counters are reported.
 * @hime5 node-repo.usage-report.scope
 */
const SCOPE = "usage-meter";

/**
 * UCUM annotation unit stating that the usage metric counts calls.
 * @hime5 node-repo.usage-report.call-unit
 */
const CALL_UNIT = "{call}";

/** Parses spooled JSON text into usage tallies, giving nothing when the text is malformed. */
const decodeTallies = Schema.decodeUnknownOption(Schema.fromJsonString(TallyList));

/**
 * Reads the usage tallies in a spool file's text, treating unreadable text as no usage so a bad
 * file never blocks reporting.
 */
export const talliesIn = (text: string): readonly Tally[] =>
  pipe(
    decodeTallies(text),
    Option.getOrElse((): readonly Tally[] => []),
  );

/**
 * Identity of a tally by library, version, export kind and export, so counts of the same export can
 * be summed.
 */
const keyOf = ({ library, version, kind, name }: Tally): string =>
  Arr.join([library, version, kind, name], "\u0000");

/** Sums the calls of tallies for the same export so each is reported once per run. */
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

/** Turns a label record into the OTLP attribute list form. */
const attributesOf = (values: Readonly<Record<string, string>>): readonly Attribute[] =>
  pipe(
    Rec.toEntries(values),
    Arr.map(([key, value]) => ({ key, value: { stringValue: value } })),
  );

/**
 * Makes the OTLP data point of one tally, labeled with code library and export semantic attributes,
 * over the given window.
 */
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

/**
 * Builds the OTLP metrics payload that reports the given tallies as a delta call counter for one
 * window.
 */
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
