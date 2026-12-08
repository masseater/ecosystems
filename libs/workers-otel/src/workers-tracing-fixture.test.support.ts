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

interface Env {
  readonly CACHE: KVNamespace;
}

const taggedError = Schema.TaggedError;

class GreetingFailed extends taggedError<GreetingFailed, { readonly brand: unique symbol }>()(
  "GreetingFailed",
  { message: Schema.String },
) {}

/** @hime5 workers-otel.test.workers-tracing-fixture.server-error Status a failed greeting answers with. */
const SERVER_ERROR = 500;

/** @hime5 workers-otel.test.workers-tracing-fixture.not-found Status answered when a thrown value is not a response. */
const NOT_FOUND = 404;

/** @hime5 workers-otel.test.workers-tracing-fixture.gate-fn Server function metadata of a sign-in gate that redirects. */
const GATE_FN = { id: "fn-2", name: "requireSignInFn", filename: "src/sign-in-gate.ts" };

/** @hime5 workers-otel.test.workers-tracing-fixture.server-fn Server function metadata of the greeting save. */
const SERVER_FN = { id: "fn-1", name: "saveGreetingFn", filename: "src/greeting.ts" };

const saveGreeting = (env: Env, key: string): Effect.Effect<string> =>
  Effect.promise(() => env.CACHE.put(key, "hello")).pipe(
    Effect.tap(() => Effect.logInfo(`cached ${key}`)),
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
  new Elysia({ adapter: CloudflareAdapter, aot: false })
    .get("/items/:id", ({ params }) => run(saveGreeting(env, `item-${params.id}`)))
    .get("/api/items/:id", ({ params }) => run(saveGreeting(env, `api-${params.id}`)));

const items = (env: Env, request: Request): Promise<Response> => app(env).handle(request);

/** @hime5 workers-otel.test.workers-tracing-fixture.compiled Elysia app compiled ahead of time, to check tracing of a compiled handler. */
const compiled = new Elysia({ adapter: CloudflareAdapter })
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

/** @hime5 workers-otel.test.workers-tracing-fixture.routes Path prefixes of the fixture Worker and the handler each one is served by. */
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

/** @hime5 workers-otel.test.workers-tracing-fixture.worker Worker under test whose fetch runs every route through the traced runner. */
export const worker = {
  fetch: (request: Request, env: Readonly<{ CACHE: KVNamespace }>): Promise<Response> =>
    run(route(env, request)),
};
