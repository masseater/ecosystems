import { createMiddleware } from "@tanstack/react-start";

const passThrough = <Result>({
  next,
}: Readonly<{ next: () => PromiseLike<Result> | Result }>): Promise<Result> =>
  Promise.resolve(next());

/** @hime5 workers-otel.workers-tracing-tanstack-start-plain.request-span */
export const requestSpan = createMiddleware().server(passThrough);

/** @hime5 workers-otel.workers-tracing-tanstack-start-plain.server-fn-span */
export const serverFnSpan = createMiddleware({ type: "function" }).server(passThrough);

export const traceRequest = passThrough;

export const traceServerFn = passThrough;
