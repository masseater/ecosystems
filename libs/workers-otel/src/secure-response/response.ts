import { Array as Arr, Effect, Option, Record as Rec, pipe } from "effect";

import { SERVER_RESPONSE_HEADERS } from "#/policy/index.ts";

/** Sets each server security header the response does not already carry, mutating the response. */
const addMissingHeaders = (response: Response): Response => {
  const missing = pipe(
    Rec.toEntries(SERVER_RESPONSE_HEADERS),
    Arr.filter(([name]) => !response.headers.has(name)),
  );
  for (const [name, value] of missing) {
    response.headers.set(name, value);
  }
  return response;
};

/**
 * Adds the missing security headers to a response, giving nothing when its headers are immutable.
 */
const addInPlace = Option.liftThrowable(addMissingHeaders);

/**
 * Adds the missing security headers, copying the response first when its headers cannot be changed.
 */
const withSecurityHeaders = (response: Response): Response =>
  pipe(
    addInPlace(response),
    Option.getOrElse(() => addMissingHeaders(new Response(response.body, response))),
  );

/**
 * Serves a request and adds the security headers the policy requires to whatever response comes
 * back.
 */
export const securedResponse = (
  serve: () => PromiseLike<Response> | Response,
): Promise<Response> => {
  const pending = Promise.resolve(serve());
  return Effect.runPromise(Effect.promise(() => pending).pipe(Effect.map(withSecurityHeaders)));
};
