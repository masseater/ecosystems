import { Effect, Option, Record as Rec, String as Str, pipe } from "effect";
import type { Layer } from "effect";
import { Headers, HttpEffect, HttpRouter, HttpServerResponse } from "effect/http";
import type { HttpBody } from "effect/http";

import { SERVER_RESPONSE_HEADERS, serverPageHeaders } from "#/policy/index.ts";
import type { PageSources } from "#/policy/index.ts";

/**
 * Header name read when a response body does not declare its media type.
 * @hime5 workers-otel.security-headers.content-type
 */
const CONTENT_TYPE = "content-type";

/**
 * Media type prefix of responses that get the page policy instead of the plain server policy.
 * @hime5 workers-otel.security-headers.html
 */
const HTML = "text/html";

/** Gives the media type a response body declares itself, if any. */
const declaredType = (body: HttpBody.HttpBody.Proto): Option.Option<string> =>
  Option.fromNullishOr(body.contentType);

/** Finds a response's media type from its body, falling back to its headers. */
const contentTypeOf = (response: HttpServerResponse.HttpServerResponse): Option.Option<string> =>
  pipe(
    declaredType(response.body),
    Option.orElse(() => Headers.get(response.headers, CONTENT_TYPE)),
  );

/**
 * Tells whether a response is an HTML page, which needs the browser page policy.
 * @stability experimental
 */
export const isHtml = (response: HttpServerResponse.HttpServerResponse): boolean =>
  pipe(contentTypeOf(response), Option.exists(Str.startsWith(HTML)));

/** Chooses the page headers for HTML responses and the server headers for everything else. */
const policyOf = (
  page: Readonly<Record<string, string>>,
  response: HttpServerResponse.HttpServerResponse,
): Readonly<Record<string, string>> => {
  if (isHtml(response)) {
    return page;
  }
  return SERVER_RESPONSE_HEADERS;
};

/** Adds the chosen policy headers to a response without overwriting headers it already sets. */
const withSecurityHeaders =
  (page: Readonly<Record<string, string>>) =>
  (response: HttpServerResponse.HttpServerResponse): HttpServerResponse.HttpServerResponse =>
    HttpServerResponse.setHeaders(
      response,
      pipe(
        policyOf(page, response),
        Rec.filter((_value, name) => !Headers.has(response.headers, name)),
      ),
    );

/**
 * Router middleware that puts security headers on every response, with a content security policy
 * built from the page's sources.
 * @stability experimental
 */
export const securityHeadersFor = (
  sources: PageSources,
): Layer.Layer<never, never, HttpRouter.HttpRouter> => {
  const secured = withSecurityHeaders(serverPageHeaders(sources));
  return HttpRouter.middleware(
    (effect) =>
      HttpEffect.withPreResponseHandler(effect, (_request, response) =>
        response.pipe(secured, Effect.succeed),
      ),
    { global: true },
  );
};
