import { Array as Arr, Option, Schema, pipe } from "effect";

import type { TailSampleBuffer, TailSampleLogEntry, TailSampleSpanSummary } from "./decision.ts";

/** @hime5 workers-otel.tail-sampling.buffer.zero */
const ZERO = 0;

/** @hime5 workers-otel.tail-sampling.buffer.one */
const ONE = 1;

/** @hime5 workers-otel.tail-sampling.buffer.limit-bytes */
const BUFFER_LIMIT_BYTES = 200_000;

/** @hime5 workers-otel.tail-sampling.buffer.error-levels */
const ERROR_LEVELS: readonly string[] = ["Error", "Fatal"];

/** @hime5 workers-otel.tail-sampling.buffer.encoder */
const encoder = new TextEncoder();

/** @hime5 workers-otel.tail-sampling.buffer.encode-json */
const encodeJson = Schema.encodeOption(Schema.fromJsonString(Schema.Unknown));

const sizeOf = (value: unknown): number =>
  pipe(
    encodeJson(value),
    Option.map((text) => encoder.encode(text).byteLength),
    Option.getOrElse(() => ZERO),
  );

const isErrorEntry = ({ level }: TailSampleLogEntry): boolean => Arr.contains(ERROR_LEVELS, level);

export const createTailSampleBuffer = (limitBytes = BUFFER_LIMIT_BYTES): TailSampleBuffer => {
  const logEntries: TailSampleLogEntry[] = [];
  const spanSummaries: TailSampleSpanSummary[] = [];
  let usedBytes = ZERO;
  let droppedLogs = ZERO;
  let droppedSpans = ZERO;
  const isKept = (value: unknown, isRequired: boolean): boolean => {
    const size = sizeOf(value);
    if (!isRequired && usedBytes + size > limitBytes) {
      return false;
    }
    usedBytes += size;
    return true;
  };
  return {
    recordLog: (entry): void => {
      if (isKept(entry, isErrorEntry(entry))) {
        logEntries.push(entry);
        return;
      }
      droppedLogs += ONE;
    },
    recordSpan: (summary): void => {
      if (isKept(summary, false)) {
        spanSummaries.push(summary);
        return;
      }
      droppedSpans += ONE;
    },
    logs: (): readonly TailSampleLogEntry[] => [...logEntries],
    spans: (): readonly TailSampleSpanSummary[] => [...spanSummaries],
    droppedLogs: (): number => droppedLogs,
    droppedSpans: (): number => droppedSpans,
  };
};
