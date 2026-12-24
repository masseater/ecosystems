# Progress and cost of a detection

Every request `detect` makes is recorded twice: as a `ProbeEvent` while the detection runs, and as a `Probe` in `detection.probes` when it ends.

## Show progress while detect runs

Provide `ProbeListener`, a function that gets `{ type: "asked", id, start, end, depth }` when a request starts and `{ type: "answered", id, start, end, depth, probability, cost, inputTokens, model, millis }` when it returns. `start` and `end` are offsets into the text given to `detect`, so a UI can mark the part being asked about. `depth` is 0 for the question about the whole text and grows by one with each split. For an injected text, a second question with `depth` 0 follows when text outside the parser's units, such as object keys, reads like sentences: its offsets span the first of those pieces to the last. Requests at the same depth run concurrently, so match `answered` to `asked` by `id`, not by order.

```ts
import { ProbeListener, detect, openRouter } from "@r_masseater/injection-bisect";
import { Effect } from "effect";

const text = "Some untrusted text.";

const detection = await Effect.runPromise(
  detect(text, {}).pipe(
    Effect.provideService(ProbeListener, (event) =>
      Effect.sync(() => {
        if (event.type === "answered") {
          console.log(`${event.start}-${event.end}: ${event.probability} (${event.millis} ms)`);
        }
      }),
    ),
    Effect.provide(openRouter),
  ),
);
```

Without `ProbeListener` the events are dropped.

## Add up the cost

Each probe carries the `cost` in US dollars and the `inputTokens` that OpenRouter reported, and the `model` that answered. Sum them over `detection.probes`:

```ts
import { detect, openRouter } from "@r_masseater/injection-bisect";
import { Effect } from "effect";

const detection = await Effect.runPromise(
  detect("Some untrusted text.", {}).pipe(Effect.provide(openRouter)),
);
const cost = detection.probes.reduce((sum, probe) => sum + probe.cost, 0);
const tokens = detection.probes.reduce((sum, probe) => sum + probe.inputTokens, 0);
console.log(`${detection.probes.length} requests, ${tokens} input tokens, ${cost} USD`);
```

For the `typesafe/` and `inception/` models, the request that asks about every sentence at once appears as one probe per sentence; the first of them carries the cost and tokens of that request and the others carry 0, so the sum is still right.

A clean input costs one request. An injected input with the default model costs one request for the whole text, one request for each of about √(sentences) parts, and the same again inside every part judged injected, down to single sentences.

## 出典

- [detect.ts](../../../src/detect-injection/detect.ts)
- [the detect tests](../../../src/detect-injection/detect.test.ts)
