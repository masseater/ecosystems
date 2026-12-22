import { receivedLogs, waitForLogs, waitForSpans } from "@r_masseater/workers-otel/vitest-otlp";
import { tailRuntimeEnv, tailWorker } from "@r_masseater/workers-otel/vitest-otlp/workers";
import { Array, Effect, Option, Predicate, String, pipe } from "effect";
import type { Cause } from "effect";
import { Miniflare } from "miniflare";
import { build } from "vite-plus";
import { expect, test } from "vite-plus/test";

import { COMPATIBILITY_DATE } from "#/config/index.ts";

type ReceivedLogRecord = Effect.Success<ReturnType<typeof waitForLogs>>[number];
type ReceivedSpan = Effect.Success<ReturnType<typeof waitForSpans>>[number];

/** @hime5 workers-otel.test.workers-tracing.worker-entry */
const WORKER_ENTRY = `${import.meta.dirname}/workers-tracing-worker-entry.ts`;

/** @hime5 workers-otel.test.workers-tracing.worker-source */
const WORKER_SOURCE = `import type { KVNamespace } from "@cloudflare/workers-types/index.ts";
import { run, withTailSampling } from "@r_masseater/workers-otel/workers-tracing/effect";
import { tracedElysia, routeHandlers } from "@r_masseater/workers-otel/workers-tracing/elysia";
import type { Handle, RouteHandler } from "@r_masseater/workers-otel/workers-tracing/elysia";
import {
  traceRequest,
  traceServerFn,
} from "@r_masseater/workers-otel/workers-tracing/tanstack-start";
import { notFound, redirect } from "@tanstack/router-core";
import { Array as Arr, Effect, Option, Schema, String, Tracer, pipe } from "effect";
import { CloudflareAdapter } from "elysia/adapter/cloudflare-worker";

interface Env {
  readonly CACHE: KVNamespace;
}

const taggedError = Schema.TaggedError;

class GreetingFailed extends taggedError<GreetingFailed, { readonly brand: unique symbol }>()(
  "GreetingFailed",
  { message: Schema.String },
) {}

const SERVER_ERROR = 500;
const NOT_FOUND = 404;
const GATE_FN = { id: "fn-2", name: "requireSignInFn", filename: "src/sign-in-gate.ts" };
const SERVER_FN = { id: "fn-1", name: "saveGreetingFn", filename: "src/greeting.ts" };

const saveGreeting = (env: Env, key: string): Effect.Effect<string> =>
  Effect.promise(() => env.CACHE.put(key, "hello")).pipe(
    Effect.tap(() => Effect.logInfo(\`cached \${key}\`)),
    Effect.withSpan("greeting.put"),
    Effect.as(key),
    Effect.withSpan("greeting.save", { attributes: { "greeting.key": key } }),
  );

const failGreeting = (): Effect.Effect<Response> =>
  Effect.fail(GreetingFailed.make({ message: "boom" })).pipe(
    Effect.withSpan("greeting.fail"),
    Effect.as(new Response("unreachable")),
    Effect.orElseSucceed(() => new Response("failed", { status: SERVER_ERROR })),
  );

const app = (env: Env): { readonly handle: Handle } =>
  tracedElysia({ adapter: CloudflareAdapter, aot: false })
    .get("/items/:id", ({ params }) => run(saveGreeting(env, \`item-\${params.id}\`)))
    .get("/api/items/:id", ({ params }) => run(saveGreeting(env, \`api-\${params.id}\`)));

const items = (env: Env, request: Request): Promise<Response> => app(env).handle(request);

const compiled = tracedElysia({ adapter: CloudflareAdapter })
  .get("/compiled/:id", ({ params }) =>
    run(Effect.succeed(params.id).pipe(Effect.withSpan("compiled.load"))),
  )
  .compile();

const viaCompiled = (request: Request): Effect.Effect<Response> =>
  Effect.promise(() => Promise.resolve(compiled.fetch(request)));

const respond = (env: Env): RouteHandler => routeHandlers(app(env).handle).GET;

const inRequest = (request: Request, answer: Effect.Effect<Response>): Effect.Effect<Response> =>
  Effect.promise(() =>
    traceRequest({
      request,
      pathname: new URL(request.url).pathname,
      handlerType: "router",
      next: () => run(answer.pipe(Effect.map((response) => ({ response })))),
    }),
  ).pipe(Effect.map(({ response }) => response));

const viaStartRoute = (env: Env, request: Request): Effect.Effect<Response> =>
  inRequest(
    request,
    Effect.promise(() => respond(env)({ request })),
  );

const callServerFn = (env: Env): Promise<{ readonly response: Response }> =>
  run(
    Effect.promise(() =>
      traceServerFn({
        method: "POST",
        serverFnMeta: SERVER_FN,
        next: () => run(saveGreeting(env, "server-fn")),
      }),
    ).pipe(Effect.map((key) => ({ response: new Response(key) }))),
  );

const viaStart = (env: Env, request: Request): Effect.Effect<Response> =>
  Effect.promise(() =>
    traceRequest({
      request,
      pathname: "/start",
      handlerType: "router",
      next: () => callServerFn(env),
    }),
  ).pipe(Effect.map(({ response }) => response));

type Route = (env: Env, request: Request) => Effect.Effect<Response>;

const answerOf = (value: unknown): Response => {
  if (value instanceof Response) {
    return value;
  }
  return new Response("missing", { status: NOT_FOUND });
};

const answerThrown = (attempt: () => Promise<Response>): Effect.Effect<Response> =>
  Effect.promise(attempt).pipe(Effect.catchDefect((thrown) => Effect.succeed(answerOf(thrown))));

const asRequest = (request: Request, attempt: () => Promise<Response>): Effect.Effect<Response> =>
  inRequest(request, answerThrown(attempt));

const viaGate: Route = (_env, request) =>
  asRequest(request, () =>
    traceServerFn({
      method: "GET",
      serverFnMeta: GATE_FN,
      next: () => run(Effect.die(redirect({ to: "/login" })).pipe(Effect.withSpan("gate.check"))),
    }),
  );

const viaMissing: Route = (_env, request) =>
  asRequest(request, () => run(Effect.fail(notFound()).pipe(Effect.withSpan("entry.find"))));

const viaBroken: Route = (_env, request) =>
  asRequest(request, () =>
    run(Effect.die(new TypeError("kaput")).pipe(Effect.withSpan("entry.break"))),
  );

const sampled: Route = () =>
  Effect.logInfo("sampled request").pipe(
    Effect.withSpan("sample.read"),
    Effect.as(new Response("sampled")),
    withTailSampling({ service: "app", verifyMarker: true }),
  );

const continued: Route = (env) =>
  Effect.currentSpan.pipe(
    Effect.flatMap(({ traceId, spanId, sampled }) =>
      Effect.promise(() => env.CACHE.get("continued")).pipe(
        Effect.withSpan("continued.fetch", {
          parent: Tracer.externalSpan({ traceId, spanId, sampled }),
          root: true,
        }),
      ),
    ),
    Effect.withSpan("continued.page"),
    Effect.orDie,
    Effect.as(new Response("continued")),
  );

const ROUTES: readonly (readonly [string, Route])[] = [
  ["/continued", continued],
  ["/sampled", sampled],
  ["/api/", viaStartRoute],
  ["/items/", (env, request): Effect.Effect<Response> => Effect.promise(() => items(env, request))],
  ["/start", viaStart],
  ["/compiled/", (_env, request): Effect.Effect<Response> => viaCompiled(request)],
  ["/fail", failGreeting],
  ["/gated", viaGate],
  ["/missing", viaMissing],
  ["/broken", viaBroken],
];

const greet: Route = (env, request) =>
  saveGreeting(env, pipe(new URL(request.url).pathname, String.slice("/".length))).pipe(
    Effect.map((key) => new Response(key)),
  );

const route: Route = (env, request) => {
  const { pathname } = new URL(request.url);
  return pipe(
    ROUTES,
    Arr.findFirst(([prefix]) => pipe(pathname, String.startsWith(prefix))),
    Option.match({
      onNone: () => greet(env, request),
      onSome: ([, handle]) => handle(env, request),
    }),
  );
};

export const worker = {
  fetch: (request: Request, env: Readonly<{ CACHE: KVNamespace }>): Promise<Response> =>
    run(route(env, request)),
};
`;

/** @hime5 workers-otel.test.workers-tracing.fixture-handler */
const FIXTURE_HANDLER = `export { worker as default } from "./fixture.mjs";`;

/** @hime5 workers-otel.test.workers-tracing.temporary-redirect */
const TEMPORARY_REDIRECT = 307;

/** @hime5 workers-otel.test.workers-tracing.not-found */
const NOT_FOUND = 404;

/** @hime5 workers-otel.test.workers-tracing.worker-conditions */
const WORKER_CONDITIONS = ["workerd", "worker", "browser", "import", "default"];

const resolveWorkerEntry = (id: string): string | undefined =>
  Option.getOrUndefined(Option.liftPredicate(id, (value) => value === WORKER_ENTRY));

const loadWorkerEntry = (id: string): string | undefined =>
  Option.liftPredicate(id, (value) => value === WORKER_ENTRY).pipe(
    Option.map(() => WORKER_SOURCE),
    Option.getOrUndefined,
  );

/** @hime5 workers-otel.test.workers-tracing.bundle */
const bundle = Effect.promise(() =>
  build({
    configFile: false,
    logLevel: "silent",
    plugins: [
      {
        name: "workers-tracing-virtual-entry",
        resolveId: resolveWorkerEntry,
        load: loadWorkerEntry,
      },
    ],
    resolve: { conditions: WORKER_CONDITIONS },
    ssr: { noExternal: true, target: "webworker", resolve: { conditions: WORKER_CONDITIONS } },
    build: {
      write: false,
      minify: false,
      target: "esnext",
      ssr: WORKER_ENTRY,
      rolldownOptions: { external: [/^(?:cloudflare:|node:)/u], output: { format: "es" } },
    },
  }),
).pipe(
  Effect.map((output) =>
    pipe(
      Array.head(Array.ensure(output)),
      Option.filter(Predicate.hasProperty("output")),
      Option.map((result) => result.output),
      Option.filter(Predicate.isIterable),
      Option.flatMap((chunks) => Array.head(Array.fromIterable(chunks))),
      Option.filter(Predicate.hasProperty("code")),
      Option.map((chunk) => chunk.code),
      Option.filter(Predicate.isString),
    ),
  ),
  Effect.flatMap(Effect.fromOption),
);

/** @hime5 workers-otel.test.workers-tracing.with-miniflare */
const withMiniflare = Effect.acquireRelease(
  Effect.all([bundle, tailWorker({ serviceName: "app" })], { concurrency: 1 }).pipe(
    Effect.map(
      ([script, tail]) =>
        new Miniflare({
          unsafeRuntimeEnv: tailRuntimeEnv(),
          workers: [
            {
              config: {
                name: "app",
                compatibilityDate: COMPATIBILITY_DATE,
                manifest: {
                  mainModule: "worker.mjs",
                  modules: {
                    "worker.mjs": { type: "esm", contents: FIXTURE_HANDLER },
                    "fixture.mjs": { type: "esm", contents: script },
                  },
                },
                env: { CACHE: { type: "kv", id: "CACHE" } },
                experimental: { streamingTailConsumers: [{ worker: tail.config.name }] },
              },
            },
            tail,
          ],
        }),
    ),
  ),
  (miniflare) => Effect.promise(() => miniflare.dispose()),
);

const statusOf = (miniflare: Miniflare, path: string): Effect.Effect<number> =>
  Effect.promise(() =>
    miniflare.dispatchFetch(`http://localhost${path}`, { redirect: "manual" }),
  ).pipe(Effect.map((response) => response.status));

const failureLogs = (traceId: string): Effect.Effect<readonly ReceivedLogRecord[], WaitError> =>
  receivedLogs.pipe(
    Effect.map(
      Array.filter(
        (record) =>
          record.traceId === traceId &&
          Predicate.isString(record.body) &&
          pipe(record.body, String.includes("request failed")),
      ),
    ),
  );

const get = (miniflare: Miniflare, path: string): Effect.Effect<string> =>
  Effect.promise(() => miniflare.dispatchFetch(`http://localhost${path}`)).pipe(
    Effect.flatMap((response) => Effect.promise(() => response.text())),
  );

/** @hime5 workers-otel.test.workers-tracing.wait-error */
type WaitError = Effect.Error<ReturnType<typeof waitForSpans>> | Cause.NoSuchElementError;

const oneSpan = (where: (span: ReceivedSpan) => boolean): Effect.Effect<ReceivedSpan, WaitError> =>
  waitForSpans({ where }).pipe(Effect.flatMap((spans) => Effect.fromOption(Array.head(spans))));

/** @hime5 workers-otel.test.workers-tracing.request-tree */
interface RequestTree {
  readonly root: ReceivedSpan;
  readonly put: ReceivedSpan;
  readonly kv: ReceivedSpan;
  readonly log: readonly ReceivedLogRecord[];
}

const requestTree = (key: string): Effect.Effect<RequestTree, WaitError> =>
  Effect.gen(function* tree() {
    const save = yield* oneSpan(
      (span) => span.name === "greeting.save" && span.attributes["greeting.key"] === key,
    );
    const root = yield* oneSpan(
      (span) => span.name === "fetch" && span.spanId === save.parentSpanId,
    );
    const put = yield* oneSpan(
      (span) => span.name === "greeting.put" && span.parentSpanId === save.spanId,
    );
    const kv = yield* oneSpan((span) => span.name === "kv_put" && span.parentSpanId === put.spanId);
    const log = yield* waitForLogs({
      where: (record) =>
        Predicate.isString(record.body) && pipe(record.body, String.includes(`cached ${key}`)),
    });
    return { root, put, kv, log };
  });

const laterRequest = (miniflare: Miniflare, key: string): ReturnType<typeof waitForLogs> =>
  get(miniflare, `/${key}`).pipe(
    Effect.andThen(
      waitForLogs({
        where: (record) =>
          Predicate.isString(record.body) && pipe(record.body, String.includes(`cached ${key}`)),
      }),
    ),
  );

const statuses = (spans: readonly ReceivedSpan[]): readonly ReceivedSpan["status"][] =>
  pipe(
    spans,
    Array.map((span) => span.status),
  );

test("Effect spans nest under their own request and wrap the platform's spans", () =>
  Effect.gen(function* effectSpans() {
    const miniflare = yield* withMiniflare;
    yield* Effect.all([get(miniflare, "/first"), get(miniflare, "/second")], { concurrency: 2 });
    const trees = yield* Effect.forEach(["first", "second"], requestTree, { concurrency: 1 });

    expect(trees).toMatchObject([
      { root: { attributes: { "url.full": "http://localhost/first" } } },
      { root: { attributes: { "url.full": "http://localhost/second" } } },
    ]);

    for (const { root, put, kv, log } of trees) {
      expect(kv.traceId).toBe(root.traceId);
      expect(log).toMatchObject([{ spanId: put.spanId, traceId: root.traceId }]);
    }
  }).pipe(Effect.scoped, Effect.runPromise));

test("a span continued from its own live span by id nests under it", () =>
  Effect.gen(function* continuedSpan() {
    const miniflare = yield* withMiniflare;
    yield* get(miniflare, "/continued");
    const page = yield* oneSpan((span) => span.name === "continued.page");
    const fetched = yield* oneSpan((span) => span.name === "continued.fetch");
    const kv = yield* oneSpan(
      (span) => span.name === "kv_get" && span.parentSpanId === fetched.spanId,
    );

    expect({ fetched, kv }).toMatchObject({
      fetched: { parentSpanId: page.spanId, traceId: page.traceId },
      kv: { traceId: page.traceId },
    });
  }).pipe(Effect.scoped, Effect.runPromise));

test("a wide event carries the trace id of the Workers trace it belongs to", () =>
  Effect.gen(function* wideEventTrace() {
    const miniflare = yield* withMiniflare;
    yield* get(miniflare, "/sampled");
    const read = yield* oneSpan((span) => span.name === "sample.read");
    const wide = yield* waitForLogs({
      where: (record) =>
        Predicate.isString(record.body) && pipe(record.body, String.includes("wide_event")),
    });
    const carriesTrace = pipe(
      wide,
      Array.some(
        ({ body }) =>
          Predicate.isString(body) && pipe(body, String.includes(`"traceId":"${read.traceId}"`)),
      ),
    );

    expect(carriesTrace).toBe(true);
  }).pipe(Effect.scoped, Effect.runPromise));

test("a failed Effect marks its span as an error", () =>
  Effect.gen(function* failedSpan() {
    const miniflare = yield* withMiniflare;
    yield* get(miniflare, "/fail");
    const spans = yield* waitForSpans({ where: (span) => span.name === "greeting.fail" });

    expect(spans).toMatchObject([
      {
        status: { code: "STATUS_CODE_ERROR" },
        attributes: { "effect.exit": "failure" },
      },
    ]);
  }).pipe(Effect.scoped, Effect.runPromise));

test("an Elysia request is a span named after its route", () =>
  Effect.gen(function* elysiaSpan() {
    const miniflare = yield* withMiniflare;
    yield* get(miniflare, "/items/42");
    const route = yield* oneSpan((span) => span.name === "GET /items/:id");

    expect(route.attributes).toMatchObject({
      "http.route": "/items/:id",
      "http.response.status_code": 200,
    });

    const saves = yield* waitForSpans({
      where: (span) => span.name === "greeting.save" && span.parentSpanId === route.spanId,
    });

    expect(saves).toMatchObject([{ attributes: { "greeting.key": "item-42" } }]);
  }).pipe(Effect.scoped, Effect.runPromise));

test("a compiled Elysia app, as Workers export it, is a span named after its route", () =>
  Effect.gen(function* compiledSpan() {
    const miniflare = yield* withMiniflare;
    yield* get(miniflare, "/compiled/7");
    const route = yield* oneSpan((span) => span.name === "GET /compiled/:id");
    const loads = yield* waitForSpans({
      where: (span) => span.name === "compiled.load" && span.parentSpanId === route.spanId,
    });

    expect(loads).toMatchObject([{ name: "compiled.load" }]);
  }).pipe(Effect.scoped, Effect.runPromise));

test("TanStack Start requests and server functions are spans", () =>
  Effect.gen(function* startSpans() {
    const miniflare = yield* withMiniflare;
    yield* get(miniflare, "/start");
    const request = yield* oneSpan((span) => span.name === "GET /start");

    expect(request.attributes).toMatchObject({
      "tanstack_start.handler": "router",
      "http.response.status_code": 200,
    });

    const serverFn = yield* oneSpan(
      (span) => span.name === "serverFn saveGreetingFn" && span.parentSpanId === request.spanId,
    );

    expect(serverFn.attributes).toMatchObject({
      "tanstack_start.server_fn.id": "fn-1",
      "code.file.path": "src/greeting.ts",
    });

    const saves = yield* waitForSpans({
      where: (span) => span.name === "greeting.save" && span.parentSpanId === serverFn.spanId,
    });

    expect(saves).toMatchObject([{ attributes: { "greeting.key": "server-fn" } }]);
  }).pipe(Effect.scoped, Effect.runPromise));

test("an Elysia route behind a TanStack Start route reuses the request span", () =>
  Effect.gen(function* sharedSpan() {
    const miniflare = yield* withMiniflare;
    yield* get(miniflare, "/api/items/7");
    const request = yield* oneSpan((span) => span.name === "GET /api/items/:id");

    expect(request.attributes).toMatchObject({
      "tanstack_start.handler": "router",
      "http.route": "/api/items/:id",
      "http.response.status_code": 200,
    });

    const saves = yield* waitForSpans({
      where: (span) => span.name === "greeting.save" && span.parentSpanId === request.spanId,
    });

    expect(saves).toMatchObject([{ attributes: { "greeting.key": "api-7" } }]);
  }).pipe(Effect.scoped, Effect.runPromise));

test("a thrown redirect is the 307 answer, not a failure", () =>
  Effect.gen(function* redirected() {
    const miniflare = yield* withMiniflare;
    const status = yield* statusOf(miniflare, "/gated");
    const request = yield* oneSpan((span) => span.name === "GET /gated");
    const serverFn = yield* oneSpan((span) => span.name === "serverFn requireSignInFn");
    const check = yield* oneSpan((span) => span.name === "gate.check");
    yield* laterRequest(miniflare, "after-gate");
    const logged = yield* failureLogs(request.traceId);

    expect([status, request.attributes, serverFn.attributes]).toMatchObject([
      TEMPORARY_REDIRECT,
      { "http.response.status_code": TEMPORARY_REDIRECT },
      { "http.response.status_code": TEMPORARY_REDIRECT },
    ]);
    expect(statuses([request, serverFn, check])).toStrictEqual([{}, {}, {}]);
    expect(logged).toStrictEqual([]);
  }).pipe(Effect.scoped, Effect.runPromise));

test("a failed notFound is the 404 answer, not a failure", () =>
  Effect.gen(function* missing() {
    const miniflare = yield* withMiniflare;
    const status = yield* statusOf(miniflare, "/missing");
    const request = yield* oneSpan((span) => span.name === "GET /missing");
    const find = yield* oneSpan((span) => span.name === "entry.find");
    yield* laterRequest(miniflare, "after-missing");
    const logged = yield* failureLogs(request.traceId);

    expect(status).toBe(NOT_FOUND);
    expect(statuses([request, find])).toStrictEqual([{}, {}]);
    expect(logged).toStrictEqual([]);
  }).pipe(Effect.scoped, Effect.runPromise));

test("a thrown error is still a failure and is logged", () =>
  Effect.gen(function* broken() {
    const miniflare = yield* withMiniflare;
    yield* statusOf(miniflare, "/broken");
    const failed = yield* oneSpan((span) => span.name === "entry.break");
    yield* waitForLogs({
      where: (record) =>
        record.traceId === failed.traceId &&
        Predicate.isString(record.body) &&
        pipe(record.body, String.includes("request failed")),
    });

    expect(failed).toMatchObject({
      status: { code: "STATUS_CODE_ERROR" },
      attributes: { "effect.exit": "failure" },
    });
  }).pipe(Effect.scoped, Effect.runPromise));

test("an Elysia 404 leaves its span unset", () =>
  Effect.gen(function* elysiaMissing() {
    const miniflare = yield* withMiniflare;
    const status = yield* statusOf(miniflare, "/items/a/b");
    const request = yield* oneSpan((span) => span.name === "GET /items/a/b");

    expect(status).toBe(NOT_FOUND);
    expect(request.attributes).toMatchObject({ "http.response.status_code": NOT_FOUND });
    expect(request.status).toStrictEqual({});
  }).pipe(Effect.scoped, Effect.runPromise));
