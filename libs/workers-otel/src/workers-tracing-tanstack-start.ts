import { createMiddleware } from "@tanstack/react-start";
import { tracing } from "cloudflare:workers";
import { Function } from "effect";

import { recordStatus, requestSpans, traced } from "#/span/index.ts";

/**
 * What TanStack Start passes to request middleware: the request, its path, the handler kind and the
 * continuation.
 */
export interface StartRequest<Result> {
  readonly request: Request;
  readonly pathname: string;
  readonly handlerType: string;
  readonly next: () => PromiseLike<Result> | Result;
}

/**
 * What TanStack Start passes to function middleware: the HTTP method, the server function's
 * identity and the continuation.
 */
export interface ServerFnCall<Result> {
  readonly method: string;
  readonly serverFnMeta: { readonly id: string; readonly name: string; readonly filename: string };
  readonly next: () => PromiseLike<Result> | Result;
}

/**
 * Wraps a TanStack Start request in a Workers span named after the method and path and records the
 * response status.
 */
export const traceRequest = <Result extends { readonly response: Response }>({
  request,
  pathname,
  handlerType,
  next,
}: StartRequest<Result>): Promise<Result> =>
  tracing.enterSpan(`${request.method} ${pathname}`, (span) => {
    span.setAttributes({
      "http.request.method": request.method,
      "url.path": pathname,
      "tanstack_start.handler": handlerType,
    });
    requestSpans.set(request, span);
    return traced(({ response }: Result) => recordStatus(response.status))(next)(span);
  });

/**
 * Wraps a server function call in its own Workers span carrying the function's id, name and file.
 */
export const traceServerFn = <Result>({
  method,
  serverFnMeta,
  next,
}: ServerFnCall<Result>): Promise<Result> =>
  tracing.enterSpan(`serverFn ${serverFnMeta.name}`, (span) => {
    span.setAttributes({
      "tanstack_start.server_fn.id": serverFnMeta.id,
      "tanstack_start.server_fn.name": serverFnMeta.name,
      "code.file.path": serverFnMeta.filename,
      "http.request.method": method,
    });
    return traced<Result>(() => Function.constVoid)(next)(span);
  });

/**
 * TanStack Start request middleware that records a span for each incoming request.
 * @hime5 workers-otel.workers-tracing-tanstack-start.request-span
 */
export const requestSpan = createMiddleware().server(traceRequest);

/**
 * TanStack Start function middleware that records a span for each server function call.
 * @hime5 workers-otel.workers-tracing-tanstack-start.server-fn-span
 */
export const serverFnSpan = createMiddleware({ type: "function" }).server(traceServerFn);
