import { Layer } from "effect";

import { runnerWith } from "#/run.ts";
import type { Run, Runner } from "#/run.ts";

/**
 * Tracing layer outside Workers, where there is nothing to export to.
 * @hime5 workers-otel.workers-tracing-effect-tracing-plain.layer
 */
export const layer: Layer.Layer<never> = Layer.empty;

/**
 * Runs Effects without tracing in browsers and Node.js, which the package resolves to instead of
 * the Workers build.
 */
export const runner: Runner = runnerWith(layer);

/** Runs an Effect without tracing or extra services outside Workers. */
export const run: Run<never> = runner(Layer.empty);

export type { Run, Runner } from "#/run.ts";
