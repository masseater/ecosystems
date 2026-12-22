import { createMiddleware } from "@tanstack/react-start";

const passThrough = <Result>({
  next,
}: Readonly<{ next: () => PromiseLike<Result> | Result }>): Promise<Result> =>
  Promise.resolve(next());

/** @hime5 workers-otel.workers-tracing-tanstack-start-plain.request-span */
const REQUEST_SPAN = createMiddleware().server(passThrough);

/** @hime5 workers-otel.workers-tracing-tanstack-start-plain.server-fn-span */
const SERVER_FN_SPAN = createMiddleware({ type: "function" }).server(passThrough);

export const requestSpan = (): typeof REQUEST_SPAN => REQUEST_SPAN;

export const serverFnSpan = (): typeof SERVER_FN_SPAN => SERVER_FN_SPAN;

export const traceRequest = passThrough;

export const traceServerFn = passThrough;
