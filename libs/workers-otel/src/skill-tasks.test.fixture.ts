/** @hime5 workers-otel.test.skill-tasks.note-model */
export const NOTE_MODEL = "@cf/meta/llama-3.1-8b-instruct";

/** @hime5 workers-otel.test.skill-tasks.browser-service */
export const BROWSER_SERVICE = "notes-web";

/** @hime5 workers-otel.test.skill-tasks.notes-start */
const NOTES_START = `import { Effect } from "effect";
import { Elysia } from "elysia";
import { CloudflareAdapter } from "elysia/adapter/cloudflare-worker";

const loadNote = (id: string) =>
  Effect.succeed({ id, title: \`note \${id}\` }).pipe(
    Effect.withSpan("notes.load", { attributes: { "note.id": id } }),
  );

export const worker = new Elysia({ adapter: CloudflareAdapter })
  .get("/notes/:id", ({ params }) => Effect.runPromise(loadNote(params.id)))
  .compile();
`;

/** @hime5 workers-otel.test.skill-tasks.notes-solutions */
export const NOTES_SOLUTIONS = {
  start: NOTES_START,
  correct: `import { run } from "@r_masseater/workers-otel/workers-tracing/effect";
import { tracedElysia } from "@r_masseater/workers-otel/workers-tracing/elysia";
import { Effect } from "effect";
import { CloudflareAdapter } from "elysia/adapter/cloudflare-worker";

const loadNote = (id: string) =>
  Effect.succeed({ id, title: \`note \${id}\` }).pipe(
    Effect.withSpan("notes.load", { attributes: { "note.id": id } }),
  );

export const worker = tracedElysia({ adapter: CloudflareAdapter })
  .get("/notes/:id", ({ params }) => run(loadNote(params.id)))
  .compile();
`,
  runPromise: `import { tracedElysia } from "@r_masseater/workers-otel/workers-tracing/elysia";
import { Effect } from "effect";
import { CloudflareAdapter } from "elysia/adapter/cloudflare-worker";

const loadNote = (id: string) =>
  Effect.succeed({ id, title: \`note \${id}\` }).pipe(
    Effect.withSpan("notes.load", { attributes: { "note.id": id } }),
  );

export const worker = tracedElysia({ adapter: CloudflareAdapter })
  .get("/notes/:id", ({ params }) => Effect.runPromise(loadNote(params.id)))
  .compile();
`,
  plainElysia: `import { run } from "@r_masseater/workers-otel/workers-tracing/effect";
import { Effect } from "effect";
import { Elysia } from "elysia";
import { CloudflareAdapter } from "elysia/adapter/cloudflare-worker";

const loadNote = (id: string) =>
  Effect.succeed({ id, title: \`note \${id}\` }).pipe(
    Effect.withSpan("notes.load", { attributes: { "note.id": id } }),
  );

export const worker = new Elysia({ adapter: CloudflareAdapter })
  .get("/notes/:id", ({ params }) => run(loadNote(params.id)))
  .compile();
`,
} as const;

/** @hime5 workers-otel.test.skill-tasks.fake-ai */
const FAKE_AI = `const ai = {
  run: (model: string, inputs: unknown, options?: unknown) =>
    Promise.resolve({
      choices: [{ finish_reason: "stop" }],
      usage: { prompt_tokens: 40, completion_tokens: 8 },
      received: options ?? null,
    }),
};
`;

/** @hime5 workers-otel.test.skill-tasks.summary-solutions */
export const SUMMARY_SOLUTIONS = {
  start: `${FAKE_AI}
export const worker = {
  fetch: async (): Promise<Response> => {
    const answer = await ai.run("${NOTE_MODEL}", { messages: [{ role: "user", content: "Summarize" }] });
    return Response.json(answer.received);
  },
};
`,
  correct: `import { run } from "@r_masseater/workers-otel/workers-tracing/effect";
import { runWorkersAi } from "@r_masseater/workers-otel/workers-tracing/workers-ai";
import { Effect } from "effect";

${FAKE_AI}
const MODEL = "${NOTE_MODEL}";

const summarize = runWorkersAi({
  operation: "chat",
  model: MODEL,
  caller: "notes.summarize",
  call: (options) =>
    ai.run(MODEL, { messages: [{ role: "user", content: "Summarize" }] }, options),
});

export const worker = {
  fetch: (): Promise<Response> =>
    run(summarize.pipe(Effect.map((answer) => Response.json(answer.received)))),
};
`,
  ignoresOptions: `import { run } from "@r_masseater/workers-otel/workers-tracing/effect";
import { runWorkersAi } from "@r_masseater/workers-otel/workers-tracing/workers-ai";
import { Effect } from "effect";

${FAKE_AI}
const MODEL = "${NOTE_MODEL}";

const summarize = runWorkersAi({
  operation: "chat",
  model: MODEL,
  caller: "notes.summarize",
  call: () => ai.run(MODEL, { messages: [{ role: "user", content: "Summarize" }] }),
});

export const worker = {
  fetch: (): Promise<Response> =>
    run(summarize.pipe(Effect.map((answer) => Response.json(answer.received)))),
};
`,
} as const;

/** @hime5 workers-otel.test.skill-tasks.video-routes */
const VIDEO_ROUTES = `const routes = Layer.mergeAll(
  HttpRouter.add(
    "GET",
    "/watch",
    HttpServerResponse.html(
      '<img src="https://i.ytimg.com/vi/abc/hqdefault.jpg"><iframe src="https://www.youtube-nocookie.com/embed/abc"></iframe>',
    ),
  ),
  HttpRouter.add("GET", "/api/videos", HttpServerResponse.jsonUnsafe([{ id: "abc" }])),
  HttpRouter.add(
    "GET",
    "/legacy",
    HttpServerResponse.setHeader(
      HttpServerResponse.html("<p>legacy</p>"),
      "content-security-policy",
      "default-src 'self'",
    ),
  ),
);`;

/** @hime5 workers-otel.test.skill-tasks.video-handler */
const VIDEO_HANDLER = `export const worker = {
  fetch: (request: Request): Promise<Response> => handler(request),
};
`;

/** @hime5 workers-otel.test.skill-tasks.video-solutions */
export const VIDEO_SOLUTIONS = {
  start: `import { Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";

${VIDEO_ROUTES}

const { handler } = HttpRouter.toWebHandler(routes, { disableLogger: true });

${VIDEO_HANDLER}`,
  correct: `import { embeddedVideoSources } from "@r_masseater/workers-otel/security-headers";
import { securityHeadersFor } from "@r_masseater/workers-otel/security-headers/http";
import { Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";

${VIDEO_ROUTES}

const { handler } = HttpRouter.toWebHandler(
  Layer.mergeAll(routes, securityHeadersFor(embeddedVideoSources())),
  { disableLogger: true },
);

${VIDEO_HANDLER}`,
  withoutSources: `import { securityHeadersFor } from "@r_masseater/workers-otel/security-headers/http";
import { Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";

${VIDEO_ROUTES}

const { handler } = HttpRouter.toWebHandler(Layer.mergeAll(routes, securityHeadersFor({})), {
  disableLogger: true,
});

${VIDEO_HANDLER}`,
} as const;

/** @hime5 workers-otel.test.skill-tasks.browser-solutions */
export const BROWSER_SOLUTIONS = {
  start: `export const worker = {
  fetch: (): Response => new Response("<html><body>notes</body></html>", {
    headers: { "content-type": "text/html" },
  }),
};
`,
  correct: `import { browserSpans } from "@r_masseater/workers-otel/workers-tracing/browser-spans";

const spans = browserSpans({ service: "${BROWSER_SERVICE}" });

export const worker = {
  fetch: (request: Request): Response | Promise<Response> => {
    if (new URL(request.url).pathname === "/otlp/v1/traces") {
      return spans(request);
    }
    return new Response("<html><body>notes</body></html>", {
      headers: { "content-type": "text/html" },
    });
  },
};
`,
  workerService: `import { browserSpans } from "@r_masseater/workers-otel/workers-tracing/browser-spans";

const spans = browserSpans({ service: "notes" });

export const worker = {
  fetch: (request: Request): Response | Promise<Response> => {
    if (new URL(request.url).pathname === "/otlp/v1/traces") {
      return spans(request);
    }
    return new Response("<html><body>notes</body></html>", {
      headers: { "content-type": "text/html" },
    });
  },
};
`,
} as const;

/** @hime5 workers-otel.test.skill-tasks.browser-export */
export const BROWSER_EXPORT = `{"resourceSpans":[{"resource":{"attributes":[{"key":"service.name","value":{"stringValue":"${BROWSER_SERVICE}"}}]},"scopeSpans":[{"scope":{"name":"document-load"},"spans":[{"traceId":"0af7651916cd43dd8448eb211c80319c","spanId":"b7ad6b7169203331","name":"documentLoad","startTimeUnixNano":"1700000000000000000","endTimeUnixNano":"1700000000250000000","attributes":[{"key":"url.full","value":{"stringValue":"http://localhost/"}}]}]}]}]}`;

/** @hime5 workers-otel.test.skill-tasks.order-id */
export const ORDER_ID = "o-7";
