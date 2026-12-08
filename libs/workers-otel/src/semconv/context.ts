/** @hime5 workers-otel.context.semconv-level-by-name */
export const SEMCONV_LEVEL = {
  information: "information",
  improvement: "improvement",
  violation: "violation",
} as const;

/** @hime5 workers-otel.context.semconv-levels */
export const SEMCONV_LEVELS = [
  SEMCONV_LEVEL.information,
  SEMCONV_LEVEL.improvement,
  SEMCONV_LEVEL.violation,
] as const;

export type SemconvLevel = (typeof SEMCONV_LEVELS)[number];

/** @hime5 workers-otel.context.semconv-options */
export interface SemconvOptions {
  readonly registry?: string;
  readonly weaver?: string;
  readonly failOn?: SemconvLevel;
}

/** @hime5 workers-otel.context.resolved-semconv */
export interface ResolvedSemconv {
  readonly registry: string;
  readonly weaver: string;
  readonly failOn: SemconvLevel;
}

/** @hime5 workers-otel.context.semconv-key */
export const SEMCONV_KEY = "vitest-otlp:semconv";

/** @hime5 workers-otel.context.forward-key */
export const FORWARD_KEY = "vitest-otlp:forward";

declare module "vite-plus/test" {
  interface ProvidedContext {
    readonly [SEMCONV_KEY]?: ResolvedSemconv;
    readonly [FORWARD_KEY]?: readonly string[];
  }
}
