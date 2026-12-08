/** @hime5 workers-otel.route-handlers.handle */
export type Handle = (request: Request) => Promise<Response>;

/** @hime5 workers-otel.route-handlers.route-handler */
export type RouteHandler = (context: Readonly<{ request: Request }>) => Promise<Response>;

/** @hime5 workers-otel.route-handlers.route-handlers */
export interface RouteHandlers {
  readonly GET: RouteHandler;
  readonly POST: RouteHandler;
  readonly PUT: RouteHandler;
  readonly PATCH: RouteHandler;
  readonly DELETE: RouteHandler;
}

export const routeHandlers = (handle: Handle): RouteHandlers => {
  const handler: RouteHandler = ({ request }) => handle(request);
  return { GET: handler, POST: handler, PUT: handler, PATCH: handler, DELETE: handler };
};
