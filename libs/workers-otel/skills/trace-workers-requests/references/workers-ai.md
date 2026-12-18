# Workers AI calls

`runWorkersAi` from `@r_masseater/workers-otel/workers-tracing/workers-ai` wraps one Workers AI call in a client span, routes it through an AI Gateway with the caller and the Workers trace id as metadata, and retries the call while Workers AI is out of capacity. Run the returned Effect like any other program of the request: inside an Effect Worker with `Cloudflare.Telemetry()`, or through `run`.

```ts
import { run } from "@r_masseater/workers-otel/workers-tracing/effect";
import { runWorkersAi } from "@r_masseater/workers-otel/workers-tracing/workers-ai";
import { Effect } from "effect";

interface Env {
  readonly AI: Ai;
}

const MODEL = "@cf/meta/llama-3.1-8b-instruct";

const summarize = (env: Env, text: string) =>
  runWorkersAi({
    operation: "chat",
    model: MODEL,
    caller: "notes.summarize",
    prompt: "summarize-note",
    call: (options) =>
      env.AI.run(MODEL, { messages: [{ role: "user", content: `Summarize: ${text}` }] }, options),
  });

export default {
  fetch: (request: Request, env: Env): Promise<Response> =>
    run(
      Effect.promise(() => request.text()).pipe(
        Effect.flatMap((text) => summarize(env, text)),
        Effect.map((answer) => Response.json(answer)),
        Effect.catchTag("WorkersAiError", ({ errorType }) =>
          Effect.succeed(new Response(`Workers AI failed: ${errorType}`, { status: 503 })),
        ),
      ),
    ),
};
```

- `call` receives `{ gateway: { id, metadata, collectLog? } }` and must pass it as the third argument of `env.AI.run`. A `call` that ignores it still answers, but the request skips the gateway and its logs carry neither the caller nor the trace id.
- `gateway` defaults to `"default"`; `collectLog` is passed only when set. `metadata` is `{ caller, trace_id }`, with the trace id of the current span.
- `operation` is `"chat"`, `"embeddings"` or `"decision"`. The span is named `<operation> <model>`, kind `client`, with `gen_ai.operation.name`, `gen_ai.provider.name` (`cloudflare.workers_ai`), `gen_ai.request.model` and `gen_ai.prompt.name` when `prompt` is set. An answer with `choices` and `usage` adds `gen_ai.response.finish_reasons`, `gen_ai.usage.input_tokens` and `gen_ai.usage.output_tokens`.
- Error `3040` (out of capacity) is retried up to 4 times with exponential backoff from 2 seconds, inside the same span. Any other error fails at once. Each failed attempt logs a warning (`gen_ai.client.inference.exception` for chat) with `error.type`, and the final failure is a `WorkersAiError` with `errorType` (the API code, the code at the start of the message, or the error name), `outOfCapacity` and `cause`.
- An answer whose `finish_reason` is neither `stop` nor `tool_calls` (for example `length`) logs the warning `Workers AI cut the answer off`. Raise the model's `max_tokens` when it appears.

Source: [src/workers-tracing-workers-ai.ts](../../../src/workers-tracing-workers-ai.ts), [src/workers-tracing-workers-ai.test.ts](../../../src/workers-tracing-workers-ai.test.ts).
