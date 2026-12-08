import { createMiddleware } from "@tanstack/react-start";

const passThrough = <Result>({
  next,
}: Readonly<{ next: () => PromiseLike<Result> | Result }>): Promise<Result> =>
  Promise.resolve(next());

/** @hime5 workers-otel.workers-tracing-tanstack-start-plain.request-span Request middleware outside Workers that only passes the request on. */
export const requestSpan = createMiddleware().server(passThrough);

/** @hime5 workers-otel.workers-tracing-tanstack-start-plain.server-fn-span Server function middleware outside Workers that only passes the call on. */
export const serverFnSpan = createMiddleware({ type: "function" }).server(passThrough);

export const traceRequest = passThrough;

export const traceServerFn = passThrough;
