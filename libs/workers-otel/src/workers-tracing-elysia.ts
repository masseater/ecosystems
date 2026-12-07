import { tracing } from "cloudflare:workers";
import { Option, Predicate, pipe } from "effect";
import { Elysia as PlainElysia } from "elysia";
import type { ElysiaConfig } from "elysia";

import { isServerError } from "#/failure.ts";
import type { Handle } from "#/route-handlers.ts";
import { markFailed, recordStatus, requestSpans, traced } from "#/span/index.ts";

/** Request handler of a plain Elysia app. */
type Fetch = PlainElysia["fetch"];

/** Current Workers span, if a request is being traced. */
const activeSpan = (): Option.Option<Span> => Option.fromUndefinedOr(tracing.getActiveSpan());

/**
 * Tells whether a thrown error carries a status below 500, which should not mark the span failed.
 */
const answersBelowServerError = (error: unknown): boolean =>
  Predicate.hasProperty(error, "status") &&
  Predicate.isNumber(error.status) &&
  !isServerError(error.status);

/**
 * Elysia plugin that renames the active span to the matched route and marks it failed on server
 * errors.
 * @hime5 workers-otel.workers-tracing-elysia.route-names
 */
const routeNames = new PlainElysia({
  name: "@r_masseater/workers-otel/workers-tracing/app/elysia",
})
  .onBeforeHandle({ as: "global" }, ({ request, route }) => {
    Option.map(activeSpan(), (span) =>
      span.updateName(`${request.method} ${route}`).setAttribute("http.route", route),
    );
  })
  .onError({ as: "global" }, ({ error }) => {
    pipe(
      activeSpan(),
      Option.filter(() => !answersBelowServerError(error)),
      Option.map(markFailed(error)),
    );
  });

/**
 * Serves a request inside a new span when nothing upstream opened one, recording the response
 * status.
 */
const ownSpan = (inner: Fetch, request: Request): Promise<Response> =>
  tracing.enterSpan(`${request.method} ${new URL(request.url).pathname}`, (span) => {
    span.setAttributes({
      "http.request.method": request.method,
      "url.path": new URL(request.url).pathname,
    });
    return traced(({ status }: Response) => recordStatus(status))(() => inner(request))(span);
  });

/** Wraps an app's handler so it reuses an existing request span or opens its own. */
const tracedFetch =
  (inner: Fetch): Handle =>
  (request) =>
    pipe(
      Option.fromUndefinedOr(requestSpans.get(request)),
      Option.match({
        onNone: () => ownSpan(inner, request),
        onSome: () => Promise.resolve(inner(request)),
      }),
    );

/** Replaces an app's handler with the traced one and returns it. */
const install = (app: object, inner: Fetch): Handle => {
  const wrapped = tracedFetch(inner);
  Object.defineProperty(app, "fetch", { value: wrapped, configurable: true, writable: true });
  return wrapped;
};

/** Drop-in Elysia constructor whose apps trace every request and name spans after their routes. */
export const Elysia: typeof PlainElysia = new Proxy(PlainElysia, {
  construct: (_target, [config]: readonly ElysiaConfig<string>[]): object => {
    const app = new PlainElysia(config);
    const compile = app.compile.bind(app);
    Object.defineProperty(app, "fetch", {
      configurable: true,
      get: (): Handle => {
        Reflect.deleteProperty(app, "fetch");
        return install(app, app.fetch);
      },
    });
    app.compile = (): typeof app => {
      install(app, compile().fetch);
      return app;
    };
    return app.use(routeNames);
  },
});

export type { Handle, RouteHandler, RouteHandlers } from "#/route-handlers.ts";
export { routeHandlers } from "#/route-handlers.ts";
