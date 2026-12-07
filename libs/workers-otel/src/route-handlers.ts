/** Fetch-style function answering a request. */
export type Handle = (request: Request) => Promise<Response>;

/** Handler a file route calls with the incoming request. */
export type RouteHandler = (context: Readonly<{ request: Request }>) => Promise<Response>;

/** Handlers of a server route for every HTTP method it accepts. */
export interface RouteHandlers {
  readonly GET: RouteHandler;
  readonly POST: RouteHandler;
  readonly PUT: RouteHandler;
  readonly PATCH: RouteHandler;
  readonly DELETE: RouteHandler;
}

/**
 * Answers every method of a route with one fetch function, so a whole app can sit behind a single
 * route.
 */
export const routeHandlers = (handle: Handle): RouteHandlers => {
  const handler: RouteHandler = ({ request }) => handle(request);
  return { GET: handler, POST: handler, PUT: handler, PATCH: handler, DELETE: handler };
};
