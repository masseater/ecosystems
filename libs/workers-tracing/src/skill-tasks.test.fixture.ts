/** @hime5 workers-tracing.test.skill-tasks.service */
export const SERVICE = "portfolio";

/** @hime5 workers-tracing.test.skill-tasks.root-span */
export const ROOT_SPAN = "GET /";

/** @hime5 workers-tracing.test.skill-tasks.child-span */
export const CHILD_SPAN = "home.load";

/** @hime5 workers-tracing.test.skill-tasks.query-path */
export const QUERY_PATH = "/client/v4/accounts/account/workers/observability/telemetry/query";

/** @hime5 workers-tracing.test.skill-tasks.queries-before-arrival */
export const QUERIES_BEFORE_ARRIVAL = 4;

/** @hime5 workers-tracing.test.skill-tasks.previous-deploy */
export const PREVIOUS_DEPLOY_EVENTS = [
  {
    $metadata: { traceId: "trace-old", spanId: "span-old-root", service: SERVICE },
    dataset: "otel",
    source: {
      service: { name: SERVICE },
      url: { full: "https://portfolio.example.com/" },
      traceId: "trace-old",
      spanId: "span-old-root",
      name: ROOT_SPAN,
    },
  },
  {
    $metadata: {
      traceId: "trace-old",
      spanId: "span-old-child",
      parentSpanId: "span-old-root",
      service: SERVICE,
    },
    dataset: "otel",
    source: {
      service: { name: SERVICE },
      traceId: "trace-old",
      spanId: "span-old-child",
      parentSpanId: "span-old-root",
      name: CHILD_SPAN,
    },
  },
] as const;
