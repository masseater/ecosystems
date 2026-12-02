import { Effect, Option, Record as Rec, String as Str, pipe } from "effect";
import type { Layer } from "effect";
import { Headers, HttpEffect, HttpRouter, HttpServerResponse } from "effect/http";
import type { HttpBody } from "effect/http";

import { SERVER_RESPONSE_HEADERS, serverPageHeaders } from "#/entities/policy/index.ts";
import type { PageSources } from "#/entities/policy/index.ts";

const CONTENT_TYPE = "content-type";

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
  return SERVER_RESPONSE_HEADERS;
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

/** @stability experimental */
export const securityHeaders = securityHeadersFor({});
