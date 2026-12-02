import { Array as Arr, Option, Record as Rec, Schema, pipe } from "effect";

import { CALLS_METRIC, NO_CALLS, TallyList } from "./tally.ts";
import type { Tally } from "./tally.ts";

/** One OTLP attribute with a string value. */
export interface Attribute {
  readonly key: string;
  readonly value: { readonly stringValue: string };
}

/** One OTLP number data point: the calls of one exported name. */
export interface DataPoint {
  readonly attributes: readonly Attribute[];
  readonly startTimeUnixNano: string;
  readonly timeUnixNano: string;
  readonly asInt: string;
}

/** The OTLP/HTTP JSON body of one export of usage counters. */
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

/** The period the counters cover and the resource that ran them. */
export interface UsageWindow {
  readonly resource: Readonly<Record<string, string>>;
  readonly startNanos: bigint;
  readonly endNanos: bigint;
}

/** @msch otlp-delta-temporality */
const DELTA = 1;

/** @msch usage-meter-scope */
const SCOPE = "usage-meter";

/** @msch usage-meter-call-unit */
const CALL_UNIT = "{call}";

const decodeTallies = Schema.decodeUnknownOption(Schema.fromJsonString(TallyList));

/**
 * Reads the counters one spool file holds.
 * @param {string} text - The text of one spool file.
 * @returns {readonly Tally[]} The counters, or none when the file is not a list of them.
 */
export const talliesIn = (text: string): readonly Tally[] =>
  pipe(
    decodeTallies(text),
    Option.getOrElse((): readonly Tally[] => []),
  );

const keyOf = ({ library, version, kind, name }: Tally): string =>
  Arr.join([library, version, kind, name], "\u0000");

/**
 * Adds up the counters of every process into one counter per exported name.
 * @param {readonly Tally[]} tallies - The counters of every spool file.
 * @returns {readonly Tally[]} One counter per library, version, kind and name.
 */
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

/**
 * Turns merged counters into one OTLP delta sum, one data point per exported name.
 * @param {UsageWindow} window - The period the counters cover and the resource that ran them.
 * @returns {(tallies: readonly Tally[]) => UsageMetrics} The OTLP/HTTP JSON body for the counters.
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
