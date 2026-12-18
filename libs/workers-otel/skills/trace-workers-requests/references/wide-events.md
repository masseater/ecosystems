# Wide events

`withTailSampling(options)` from `@r_masseater/workers-otel/workers-tracing/effect` turns one request into at most one log line, `wide_event`, that holds the request's logs and span summaries. It decides after the request has finished, so it keeps every failed or slow request and a sample of the rest.

```ts
import {
  TRACE_VERIFY_HEADER,
  run,
  withTailSampling,
} from "@r_masseater/workers-otel/workers-tracing/effect";
import { Effect } from "effect";

const listNotes = Effect.logInfo("listing notes").pipe(
  Effect.andThen(Effect.sync(() => Response.json([]))),
  Effect.withSpan("notes.list"),
);

export default {
  fetch: (request: Request): Promise<Response> =>
    run(
      listNotes.pipe(
        withTailSampling({
          service: "notes",
          route: "/notes",
          method: request.method,
          verifyMarker: request.headers.get(TRACE_VERIFY_HEADER),
        }),
      ),
    ),
};
```

- The event is written when the program fails or logs at Error or above, when the status is 400 or more, when the request took at least `slowThresholdMs` (default `DEFAULT_SLOW_THRESHOLD_MS`, 1000), when `verifyMarker` is `true` or a non-empty string, or when a random roll falls under `tailSampleRate` (default `DEFAULT_TAIL_SAMPLE_RATE`, 0.01). Otherwise nothing is logged.
- The status comes from the program's result or failure when it is a `Response` (a TanStack `redirect` is one) or an object with a numeric `status`, then from `statusCode` in the options; a failure without one counts as 500 and a success without one as 200.
- Inside `withTailSampling`, `Effect.log*` lines go only to the event's buffer, not to the console. Spans still go to the tracer that was in place (the Workers tracer under `run`) and are also summarized in the event.
- `traceId` in the event is the id of the Workers trace the request belongs to, so `$metadata.traceId` finds its spans in Workers Observability. Outside Workers it falls back to the Effect trace id.
- When the result is an `HttpServerResponse` with a streamed body, the event is written when the stream ends and carries `streamMs`.
- `onFlush(event)` replaces the console line, for example to also write the event to R2. `attributes` are copied into the event. `sampleRoll` and `now` replace `Math.random` and `Date.now` in tests.
- Send the header named by `TRACE_VERIFY_HEADER` (`x-trace-verify`) from a check that must always find its request.

Source: [src/tail-sampling/effect.ts](../../../src/tail-sampling/effect.ts), [src/tail-sampling/decision.ts](../../../src/tail-sampling/decision.ts), [src/tail-sampling/outcome.ts](../../../src/tail-sampling/outcome.ts).
