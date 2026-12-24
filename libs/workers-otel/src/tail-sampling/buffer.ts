import { Array as Arr, Option, Schema, String as Str, pipe } from "effect";

import { EXCEPTION_MESSAGE, EXCEPTION_STACKTRACE } from "#/exception/index.ts";

import type { TailSampleBuffer, TailSampleLogEntry, TailSampleSpanSummary } from "./decision.ts";

/** @hime5 workers-otel.tail-sampling.buffer.zero */
const ZERO = 0;

/** @hime5 workers-otel.tail-sampling.buffer.one */
const ONE = 1;

/** @hime5 workers-otel.tail-sampling.buffer.limit-bytes */
const BUFFER_LIMIT_BYTES = 200_000;

/** @hime5 workers-otel.tail-sampling.buffer.error-share */
const ERROR_SHARE = 0.2;

/** @hime5 workers-otel.tail-sampling.buffer.short-text-length */
const SHORT_TEXT_LENGTH = 1000;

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

const shortText = Str.takeLeft(SHORT_TEXT_LENGTH);

const shortened = ({
  annotations: _annotations,
  ...entry
}: TailSampleLogEntry): TailSampleLogEntry => ({
  ...entry,
  message: shortText(entry.message),
  ...pipe(
    Option.fromUndefinedOr(entry[EXCEPTION_MESSAGE]),
    Option.match({
      onNone: () => ({}),
      onSome: (message) => ({ [EXCEPTION_MESSAGE]: shortText(message) }),
    }),
  ),
  ...pipe(
    Option.fromUndefinedOr(entry[EXCEPTION_STACKTRACE]),
    Option.match({
      onNone: () => ({}),
      onSome: (stack) => ({ [EXCEPTION_STACKTRACE]: shortText(stack) }),
    }),
  ),
});

const formsOf = (entry: TailSampleLogEntry): readonly TailSampleLogEntry[] => {
  if (isErrorEntry(entry)) {
    return [entry, shortened(entry)];
  }
  return [entry];
};

export const createTailSampleBuffer = (limitBytes = BUFFER_LIMIT_BYTES): TailSampleBuffer => {
  const logEntries: TailSampleLogEntry[] = [];
  const spanSummaries: TailSampleSpanSummary[] = [];
  let usedBytes = ZERO;
  let droppedLogs = ZERO;
  let droppedSpans = ZERO;
  const errorLimitBytes = limitBytes * (ONE + ERROR_SHARE);
  const isKept = (value: unknown, limit: number): boolean => {
    const size = sizeOf(value);
    if (usedBytes + size > limit) {
      return false;
    }
    usedBytes += size;
    return true;
  };
  const limitOf = (entry: TailSampleLogEntry): number => {
    if (isErrorEntry(entry)) {
      return errorLimitBytes;
    }
    return limitBytes;
  };
  return {
    recordLog: (entry): void => {
      const limit = limitOf(entry);
      for (const form of formsOf(entry)) {
        if (isKept(form, limit)) {
          logEntries.push(form);
          return;
        }
      }
      droppedLogs += ONE;
    },
    recordSpan: (summary): void => {
      if (isKept(summary, limitBytes)) {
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
