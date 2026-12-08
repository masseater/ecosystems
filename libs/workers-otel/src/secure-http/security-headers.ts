import { Effect, Option, Record as Rec, String as Str, pipe } from "effect";
import type { Layer } from "effect";
import { Headers, HttpEffect, HttpRouter, HttpServerResponse } from "effect/http";
import type { HttpBody } from "effect/http";

import { SITE_RESOURCE_HEADERS, serverPageHeaders } from "#/policy/index.ts";
import type { PageSources } from "#/policy/index.ts";

/** @hime5 workers-otel.security-headers.content-type Header name read when a response body does not declare its media type. */
const CONTENT_TYPE = "content-type";

/** @hime5 workers-otel.security-headers.html Media type prefix of responses that get the page policy instead of the plain server policy. */
const HTML = "text/html";

const declaredType = (body: HttpBody.HttpBody.Proto): Option.Option<string> =>
  Option.fromNullishOr(body.contentType);

const contentTypeOf = (response: HttpServerResponse.HttpServerResponse): Option.Option<string> =>
  pipe(
    declaredType(response.body),
    Option.orElse(() => Headers.get(response.headers, CONTENT_TYPE)),
  );

/** @stability experimental */
export const isHtml = (response: HttpServerResponse.HttpServerResponse): boolean =>
  pipe(contentTypeOf(response), Option.exists(Str.startsWith(HTML)));

const policyOf = (
  page: Readonly<Record<string, string>>,
  response: HttpServerResponse.HttpServerResponse,
): Readonly<Record<string, string>> => {
  if (isHtml(response)) {
    return page;
  }
  return SITE_RESOURCE_HEADERS;
};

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

/** @stability experimental */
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
