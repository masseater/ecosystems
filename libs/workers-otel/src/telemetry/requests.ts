/** Raw export request bodies the collector received, kept apart for traces, logs and metrics. */
export interface Requests {
  readonly traces: readonly unknown[];
  readonly logs: readonly unknown[];
  readonly metrics: readonly unknown[];
}

/** Kind of telemetry signal: traces, logs or metrics. */
export type SignalKey = keyof Requests;
