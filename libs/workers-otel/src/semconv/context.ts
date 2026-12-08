/**
 * Weaver finding levels keyed by themselves, so a check names the level it compares against rather than spelling it.
 * @hime5 workers-otel.context.semconv-level-by-name
 */
export const SEMCONV_LEVEL = {
  information: "information",
  improvement: "improvement",
  violation: "violation",
} as const;

/**
 * Weaver advice levels in increasing severity, used to compare a finding with the configured
 * failure level.
 * @hime5 workers-otel.context.semconv-levels
 */
export const SEMCONV_LEVELS = [
  SEMCONV_LEVEL.information,
  SEMCONV_LEVEL.improvement,
  SEMCONV_LEVEL.violation,
] as const;

/** Severity of a Weaver semantic convention finding, used to decide which findings fail a test. */
export type SemconvLevel = (typeof SEMCONV_LEVELS)[number];

/** Settings for checking exported telemetry against a semantic convention registry with Weaver. */
export interface SemconvOptions {
  readonly registry?: string;
  readonly weaver?: string;
  readonly failOn?: SemconvLevel;
}

/** Semantic convention settings with the registry, Weaver binary and failure level filled in. */
export interface ResolvedSemconv {
  readonly registry: string;
  readonly weaver: string;
  readonly failOn: SemconvLevel;
}

/**
 * Key under which the Vitest plugin provides resolved semantic convention settings to test workers.
 * @hime5 workers-otel.context.semconv-key
 */
export const SEMCONV_KEY = "vitest-otlp:semconv";

/**
 * Key under which the Vitest plugin provides the endpoints that received telemetry is forwarded to.
 * @hime5 workers-otel.context.forward-key
 */
export const FORWARD_KEY = "vitest-otlp:forward";

declare module "vite-plus/test" {
  /** Values the Vitest plugin hands from the main process to test workers through inject. */
  interface ProvidedContext {
    readonly [SEMCONV_KEY]?: ResolvedSemconv;
    readonly [FORWARD_KEY]?: readonly string[];
  }
}
