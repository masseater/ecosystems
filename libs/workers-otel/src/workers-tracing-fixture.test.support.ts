import type { KVNamespace } from "@cloudflare/workers-types/index.ts";
import { run } from "@r_masseater/workers-otel/workers-tracing/effect";
import { Elysia, routeHandlers } from "@r_masseater/workers-otel/workers-tracing/elysia";
import type { Handle, RouteHandler } from "@r_masseater/workers-otel/workers-tracing/elysia";
import {
  traceRequest,
  traceServerFn,
} from "@r_masseater/workers-otel/workers-tracing/tanstack-start";
import { notFound, redirect } from "@tanstack/router-core";
import { Array as Arr, Effect, Option, Schema, String, pipe } from "effect";
import { CloudflareAdapter } from "elysia/adapter/cloudflare-worker";

/** Bindings of the fixture Worker: a KV namespace used as a cache. */
interface Env {
  readonly CACHE: KVNamespace;
}

/** Schema helper the fixture's error class is built from. */
const taggedError = Schema.TaggedError;

class GreetingFailed extends taggedError<GreetingFailed, { readonly brand: unique symbol }>()(
  "GreetingFailed",
  { message: Schema.String },
) {}

/**
 * Status a failed greeting answers with.
 * @hime5 workers-otel.test.workers-tracing-fixture.server-error
 */
const SERVER_ERROR = 500;

/**
 * Status answered when a thrown value is not a response.
 * @hime5 workers-otel.test.workers-tracing-fixture.not-found
 */
const NOT_FOUND = 404;

/**
 * Server function metadata of a sign-in gate that redirects.
 * @hime5 workers-otel.test.workers-tracing-fixture.gate-fn
 */
const GATE_FN = { id: "fn-2", name: "requireSignInFn", filename: "src/sign-in-gate.ts" };

/**
 * Server function metadata of the greeting save.
 * @hime5 workers-otel.test.workers-tracing-fixture.server-fn
 */
const SERVER_FN = { id: "fn-1", name: "saveGreetingFn", filename: "src/greeting.ts" };

/**
 * Writes a greeting to the cache inside nested spans with a log, so tests can see child spans and
 * logs.
 */
const saveGreeting = (env: Env, key: string): Effect.Effect<string> =>
  Effect.promise(() => env.CACHE.put(key, "hello")).pipe(
    Effect.tap(() => Effect.logInfo(`cached ${key}`)),
    Effect.withSpan("greeting.put"),
    Effect.as(key),
    Effect.withSpan("greeting.save", { attributes: { "greeting.key": key } }),
  );

/** Fails inside a span and answers with a server error, so tests can see a failed span. */
const failGreeting = (): Effect.Effect<Response> =>
  Effect.fail(GreetingFailed.make({ message: "boom" })).pipe(
    Effect.withSpan("greeting.fail"),
    Effect.as(new Response("unreachable")),
    Effect.orElseSucceed(() => new Response("failed", { status: SERVER_ERROR })),
  );

/** Elysia app of the fixture with item routes that save greetings. */
const app = (env: Env): { readonly handle: Handle } =>
  new Elysia({ adapter: CloudflareAdapter, aot: false })
    .get("/items/:id", ({ params }) => run(saveGreeting(env, `item-${params.id}`)))
    .get("/api/items/:id", ({ params }) => run(saveGreeting(env, `api-${params.id}`)));

/** Answers a request through the Elysia app. */
const items = (env: Env, request: Request): Promise<Response> => app(env).handle(request);

/**
 * Elysia app compiled ahead of time, to check tracing of a compiled handler.
 * @hime5 workers-otel.test.workers-tracing-fixture.compiled
 */
const compiled = new Elysia({ adapter: CloudflareAdapter })
  .get("/compiled/:id", ({ params }) =>
    run(Effect.succeed(params.id).pipe(Effect.withSpan("compiled.load"))),
  )
  .compile();

/** Answers a request through the compiled Elysia app. */
const viaCompiled = (request: Request): Effect.Effect<Response> =>
  Effect.promise(() => Promise.resolve(compiled.fetch(request)));

/** TanStack Start route handler that serves GET through the Elysia app. */
const respond = (env: Env): RouteHandler => routeHandlers(app(env).handle).GET;

/** Runs an answer inside a traced TanStack Start request. */
const inRequest = (request: Request, answer: Effect.Effect<Response>): Effect.Effect<Response> =>
  Effect.promise(() =>
    traceRequest({
      request,
      pathname: new URL(request.url).pathname,
      handlerType: "router",
      next: () => run(answer.pipe(Effect.map((response) => ({ response })))),
    }),
  ).pipe(Effect.map(({ response }) => response));

/** Answers a request through a Start route handler inside a traced request. */
const viaStartRoute = (env: Env, request: Request): Effect.Effect<Response> =>
  inRequest(
    request,
    Effect.promise(() => respond(env)({ request })),
  );

/** Calls the greeting server function through the tracing middleware. */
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

/** Answers a request through a traced Start request that calls a server function. */
const viaStart = (env: Env, request: Request): Effect.Effect<Response> =>
  Effect.promise(() =>
    traceRequest({
      request,
      pathname: "/start",
      handlerType: "router",
      next: () => callServerFn(env),
    }),
  ).pipe(Effect.map(({ response }) => response));

/** Handler of one fixture path, given the bindings and the request. */
type Route = (env: Env, request: Request) => Effect.Effect<Response>;

/** Turns a thrown value into a response, answering not found when it is not one. */
const answerOf = (value: unknown): Response => {
  if (value instanceof Response) {
    return value;
  }
  return new Response("missing", { status: NOT_FOUND });
};

/** Answers with whatever response a handler throws, as router redirects and not-found do. */
const answerThrown = (attempt: () => Promise<Response>): Effect.Effect<Response> =>
  Effect.promise(attempt).pipe(Effect.catchDefect((thrown) => Effect.succeed(answerOf(thrown))));

/** Runs a handler that may throw responses inside a traced request. */
const asRequest = (request: Request, attempt: () => Promise<Response>): Effect.Effect<Response> =>
  inRequest(request, answerThrown(attempt));

/** Answers through a server function that redirects to sign-in, to check spans of a redirect. */
const viaGate: Route = (_env, request) =>
  asRequest(request, () =>
    traceServerFn({
      method: "GET",
      serverFnMeta: GATE_FN,
      next: () => run(Effect.die(redirect({ to: "/login" })).pipe(Effect.withSpan("gate.check"))),
    }),
  );

/** Answers through a handler that fails with not found. */
const viaMissing: Route = (_env, request) =>
  asRequest(request, () => run(Effect.fail(notFound()).pipe(Effect.withSpan("entry.find"))));

/** Answers through a handler that dies with an unexpected error. */
const viaBroken: Route = (_env, request) =>
  asRequest(request, () =>
    run(Effect.die(new TypeError("kaput")).pipe(Effect.withSpan("entry.break"))),
  );

/**
 * Path prefixes of the fixture Worker and the handler each one is served by.
 * @hime5 workers-otel.test.workers-tracing-fixture.routes
 */
const ROUTES: readonly (readonly [string, Route])[] = [
  ["/api/", viaStartRoute],
  ["/items/", (env, request): Effect.Effect<Response> => Effect.promise(() => items(env, request))],
  ["/start", viaStart],
  ["/compiled/", (_env, request): Effect.Effect<Response> => viaCompiled(request)],
  ["/fail", failGreeting],
  ["/gated", viaGate],
  ["/missing", viaMissing],
  ["/broken", viaBroken],
];

/** Saves a greeting keyed by the path, for paths no route claims. */
const greet: Route = (env, request) =>
  saveGreeting(env, pipe(new URL(request.url).pathname, String.slice("/".length))).pipe(
    Effect.map((key) => new Response(key)),
  );

/** Picks the handler for a request by path prefix, greeting by default. */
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

/**
 * Worker under test whose fetch runs every route through the traced runner.
 * @hime5 workers-otel.test.workers-tracing-fixture.worker
 */
export const worker = {
  fetch: (request: Request, env: Readonly<{ CACHE: KVNamespace }>): Promise<Response> =>
    run(route(env, request)),
};
