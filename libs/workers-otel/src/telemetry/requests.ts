/** @hime5 workers-otel.requests.requests */
export interface Requests {
  readonly traces: readonly unknown[];
  readonly logs: readonly unknown[];
  readonly metrics: readonly unknown[];
}

/** @hime5 workers-otel.requests.signal-key */
export type SignalKey = keyof Requests;
