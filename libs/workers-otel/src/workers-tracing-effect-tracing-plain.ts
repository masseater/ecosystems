import { Layer } from "effect";

import { runnerWith } from "#/run.ts";
import type { Run, Runner } from "#/run.ts";

/** @hime5 workers-otel.workers-tracing-effect-tracing-plain.layer */
export const layer: Layer.Layer<never> = Layer.empty;

export const runner: Runner = runnerWith(layer);

export const run: Run<never> = runner(Layer.empty);

export {
  CurrentTailSampleBuffer,
  DEFAULT_SLOW_THRESHOLD_MS,
  DEFAULT_TAIL_SAMPLE_RATE,
  TRACE_VERIFY_HEADER,
  createTailSampleBuffer,
  formatWideEvent,
  recordTailLog,
  recordTailSpan,
  shouldFlushTailSample,
  withTailSampling,
} from "#/tail-sampling/index.ts";
