import { Layer } from "effect";

import { runnerWith } from "#/run.ts";
import type { Run, Runner } from "#/run.ts";

/** @hime5 workers-otel.workers-tracing-effect-tracing-plain.layer */
export const layer: Layer.Layer<never> = Layer.empty;

export const runner: Runner = runnerWith(layer);

export const run: Run<never> = runner(Layer.empty);

export {
  CurrentTailSampleBuffer,
  createTailSampleBuffer,
  formatWideEvent,
  recordTailLog,
  recordTailSpan,
  shouldFlushTailSample,
  verifyMarkerIn,
  withTailSampling,
} from "#/tail-sampling/index.ts";
