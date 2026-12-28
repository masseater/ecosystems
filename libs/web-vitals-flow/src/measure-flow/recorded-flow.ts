import { Array, Effect, Option, pipe } from "effect";
import type { FlowResult } from "lighthouse";

type RuntimeError = Pick<NonNullable<FlowResult.Step["lhr"]["runtimeError"]>, "code" | "message">;

/** @hime5 web-vitals-flow.recorded-flow.measured-flow */
interface MeasuredFlow {
  readonly result: {
    readonly steps: readonly { readonly lhr: { readonly runtimeError?: RuntimeError } }[];
  };
}

/** @hime5 web-vitals-flow.recorded-flow.retries */
const RETRIES = 2;

/** @hime5 web-vitals-flow.recorded-flow.recording-errors */
const RECORDING_ERRORS: readonly string[] = [
  "NO_TRACING_STARTED",
  "NO_RESOURCE_REQUEST",
  "NO_NAVSTART",
  "NO_DCL",
  "TRACING_ALREADY_STARTED",
  "PARSING_PROBLEM",
  "READ_FAILED",
];

const recordingErrorsOf = ({ result }: MeasuredFlow): readonly RuntimeError[] =>
  pipe(
    result.steps,
    Array.map(({ lhr }) => Option.fromNullishOr(lhr.runtimeError)),
    Array.getSomes,
    Array.filter(({ code }) => pipe(RECORDING_ERRORS, Array.contains(code))),
  );

export const recordedFlow = <Flow extends MeasuredFlow, Failure, Services>(
  measure: Effect.Effect<Flow, Failure, Services>,
): Effect.Effect<Flow, Failure, Services> =>
  measure.pipe(
    Effect.tap((flow) =>
      Effect.forEach(
        recordingErrorsOf(flow),
        ({ code, message }) =>
          Effect.logWarning("Lighthouse could not record a step").pipe(
            Effect.annotateLogs({ code, message }),
          ),
        { concurrency: 1 },
      ),
    ),
    Effect.repeat({
      times: RETRIES,
      while: (flow) => pipe(recordingErrorsOf(flow), Array.isReadonlyArrayNonEmpty),
    }),
  );
