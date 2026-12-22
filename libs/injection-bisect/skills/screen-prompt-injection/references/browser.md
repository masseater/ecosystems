# Running detection in a browser

The package runs in the browser without a server: `readDocument` reads the file the user picked, and `detect` calls OpenRouter directly.

## Use the user's key, not an environment variable

A browser has no `OPENROUTER_API_KEY`. Provide `openRouterPerRequest` and pass the key the user entered with `withApiKey`. Never ship your own key in the page, because anyone can read it there.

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
  }).pipe(withApiKey(apiKey), Effect.provide(openRouterPerRequest));
```

Act on the result with `outcomeOf` and `removeRegions` as in the main procedure.

## Allow the sources it loads

OCR of images and scanned PDF pages loads the tesseract.js worker, its WebAssembly core and the language data from jsDelivr, and `detect` calls `https://openrouter.ai`. `browserSources()` lists what a content security policy must allow, pinned to the tesseract.js version the package uses:

```ts
import { browserSources } from "@r_masseater/injection-bisect";

const sources = browserSources();
const policy = [
  `script-src 'self' ${sources.script.join(" ")}`,
  `worker-src 'self' ${sources.worker.join(" ")}`,
  `connect-src 'self' ${sources.connect.join(" ")}`,
].join("; ");
```

Without these entries text formats still work, but reading an image or a scanned PDF fails with `ReadError`, and without `https://openrouter.ai` in `connect-src` every `detect` fails with `JudgeError`.

## Offer the formats it reads

`formatsOf()` returns `"auto"` and every format name `readDocument` accepts, for a format picker. Pass `{ parsers, readers }` when you added your own.

## 出典

- [browser-sources.ts](../../../src/read-document/browser-sources.ts)
- [openrouter.ts](../../../src/judge/openrouter.ts)
- [document.ts](../../../src/read-document/document.ts)
