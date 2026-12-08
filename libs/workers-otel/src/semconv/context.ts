/** @hime5 workers-otel.context.semconv-level-by-name Weaver finding levels keyed by themselves, so a check names the level it compares against rather than spelling it. */
export const SEMCONV_LEVEL = {
  information: "information",
  improvement: "improvement",
  violation: "violation",
} as const;

/** @hime5 workers-otel.context.semconv-levels Weaver advice levels in increasing severity, used to compare a finding with the configured failure level. */
export const SEMCONV_LEVELS = [
  SEMCONV_LEVEL.information,
  SEMCONV_LEVEL.improvement,
  SEMCONV_LEVEL.violation,
] as const;

export type SemconvLevel = (typeof SEMCONV_LEVELS)[number];

export interface SemconvOptions {
  readonly registry?: string;
  readonly weaver?: string;
  readonly failOn?: SemconvLevel;
}

export interface ResolvedSemconv {
  readonly registry: string;
  readonly weaver: string;
  readonly failOn: SemconvLevel;
}

/** @hime5 workers-otel.context.semconv-key Key under which the Vitest plugin provides resolved semantic convention settings to test workers. */
export const SEMCONV_KEY = "vitest-otlp:semconv";

/** @hime5 workers-otel.context.forward-key Key under which the Vitest plugin provides the endpoints that received telemetry is forwarded to. */
export const FORWARD_KEY = "vitest-otlp:forward";

declare module "vite-plus/test" {
  interface ProvidedContext {
    readonly [SEMCONV_KEY]?: ResolvedSemconv;
    readonly [FORWARD_KEY]?: readonly string[];
  }
}
