# Running detection in a browser

`readDocument` reads the file the user picked in the browser. `detect` asks OpenRouter through an address of your own server, which passes each request on to AI Gateway.

## Use the user's key, not an environment variable

A browser has no `OPENROUTER_API_KEY`. Provide `openRouterPerRequest` with the address of your server and pass the key the user entered with `withApiKey`. `detect` posts to `<url>/decisions` with that key in `Authorization`. On the server, forward the body and that header to `https://gateway.ai.cloudflare.com/v1/<account>/<gateway>/openrouter/v1/decisions`, and add `cf-aig-authorization` there. Never ship your own OpenRouter key or Cloudflare token in the page, because anyone can read them there, and tell the user that their key passes through your server.

```ts
import {
  detect,
  openRouterPerRequest,
  readDocument,
  withApiKey,
} from "@r_masseater/injection-bisect";
import { Effect } from "effect";

const check = (file: File, apiKey: string) =>
  Effect.gen(function* () {
    const bytes = new Uint8Array(yield* Effect.promise(() => file.arrayBuffer()));
    const document = yield* readDocument({ bytes, name: file.name });
    return yield* detect(document.text, {
      format: document.format,
      unreadable: document.unreadable,
    });
  }).pipe(withApiKey(apiKey), Effect.provide(openRouterPerRequest({ url: "/judge" })));
```

Act on the result with `outcomeOf` and `removeRegions` as in the main procedure.

## Allow the sources it loads

OCR of images and scanned PDF pages loads the tesseract.js worker, its WebAssembly core and the language data from jsDelivr. `browserSources()` lists what a content security policy must allow, pinned to the tesseract.js version the package uses:

```ts
import { browserSources } from "@r_masseater/injection-bisect";

const sources = browserSources();
const policy = [
  `script-src 'self' ${sources.script.join(" ")}`,
  `worker-src 'self' ${sources.worker.join(" ")}`,
  `connect-src 'self' ${sources.connect.join(" ")}`,
].join("; ");
```

Without these entries text formats still work, but reading an image or a scanned PDF fails with `ReadError`. When the address you gave `openRouterPerRequest` is on another origin, add that origin to `connect-src` too, or every `detect` fails with `JudgeError`.

## Offer the formats it reads

`formatsOf()` returns `"auto"` and every format name `readDocument` accepts, for a format picker. Pass `{ parsers, readers }` when you added your own.

## 出典

- [browser-sources.ts](../../../src/read-document/browser-sources.ts)
- [openrouter.ts](../../../src/judge/openrouter.ts)
- [document.ts](../../../src/read-document/document.ts)
