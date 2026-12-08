import { createMiddleware } from "@tanstack/react-start";

/** Calls the next handler as is, recording nothing. */
const passThrough = <Result>({
  next,
}: Readonly<{ next: () => PromiseLike<Result> | Result }>): Promise<Result> =>
  Promise.resolve(next());

/**
 * Request middleware outside Workers that only passes the request on.
 * @hime5 workers-otel.workers-tracing-tanstack-start-plain.request-span
 */
export const requestSpan = createMiddleware().server(passThrough);

/**
 * Server function middleware outside Workers that only passes the call on.
 * @hime5 workers-otel.workers-tracing-tanstack-start-plain.server-fn-span
 */
export const serverFnSpan = createMiddleware({ type: "function" }).server(passThrough);

/** Runs a request handler without tracing outside Workers. */
export const traceRequest = passThrough;

/** Runs a server function without tracing outside Workers. */
export const traceServerFn = passThrough;
