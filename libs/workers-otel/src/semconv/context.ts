/** Severity of a Weaver semantic convention finding, used to decide which findings fail a test. */
export type SemconvLevel = "violation" | "improvement" | "information";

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
