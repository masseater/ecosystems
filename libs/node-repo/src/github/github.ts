import { Config, Effect, Redacted } from "effect";
import type { Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import type { HttpBody, HttpClientError, HttpMethod } from "effect/http";

/**
 * Base URL of the GitHub REST API that every repository request is built on.
 * @hime5 node-repo.github.api-base-url
 */
const API = "https://api.github.com";

/**
 * Headers sent with every GitHub REST call, pinning the JSON media type, the client identity and
 * the API version so responses stay stable.
 * @hime5 node-repo.github.request-headers
 */
const HEADERS = {
  accept: "application/vnd.github+json",
  "user-agent": "@r_masseater/node-repo/github-workflow",
  "x-github-api-version": "2022-11-28",
};

/**
 * Errors a GitHub call can end with: missing configuration, an unencodable body or a failed HTTP
 * exchange.
 * @internal
 */
export type Failure = Config.ConfigError | HttpBody.HttpBodyError | HttpClientError.HttpClientError;

/**
 * A GitHub call that needs an HTTP client and fails only with the known request errors.
 * @internal
 */
export type Sent<Success> = Effect.Effect<Success, Failure, HttpClient.HttpClient>;

/**
 * Builds an authenticated request against the current repository's API path, reading the repository
 * and token from the environment.
 */
const requestTo = Effect.fn("requestTo")(function* requestTo(
  method: HttpMethod.HttpMethod,
  path: string,
) {
  const repository = yield* Config.String("GITHUB_REPOSITORY");
  const token = yield* Config.Redacted("GH_TOKEN").pipe(
    Config.orElse(() => Config.Redacted("GITHUB_TOKEN")),
  );
  return HttpClientRequest.make(method)(`${API}/repos/${repository}/${path}`).pipe(
    HttpClientRequest.bearerToken(Redacted.value(token)),
    HttpClientRequest.setHeaders(HEADERS),
  );
});

/** Sends a request and fails unless the response status is a success. */
const execute = Effect.fn("execute")(function* execute(
  request: HttpClientRequest.HttpClientRequest,
) {
  const client = yield* HttpClient.HttpClient;
  const response = yield* client.execute(request);
  return yield* HttpClientResponse.filterStatusOk(response);
});

/** Sends a request that carries a JSON body, such as a POST or PATCH. */
const withBody = Effect.fn("withBody")(function* withBody(
  method: HttpMethod.HttpMethod.WithBody,
  path: string,
  body: unknown,
) {
  const request = yield* requestTo(method, path);
  const filled = yield* HttpClientRequest.bodyJson(request, body);
  return yield* execute(filled);
});

/**
 * Makes a reader that fetches a repository API path and decodes the JSON response with the given
 * schema.
 */
const getJsonOf =
  <Codec extends Schema.Constraint>(schema: Codec) =>
  (
    path: string,
  ): Effect.Effect<
    Codec["Type"],
    Failure | Schema.SchemaError,
    HttpClient.HttpClient | Codec["DecodingServices"]
  > =>
    requestTo("GET", path).pipe(
      Effect.flatMap(execute),
      Effect.flatMap(HttpClientResponse.schemaBodyJson(schema)),
    );

/**
 * Makes a writer that posts a JSON body to a repository API path and decodes the response with the
 * given schema.
 */
const postJsonOf =
  <Codec extends Schema.Constraint>(schema: Codec) =>
  ({
    path,
    body,
  }: Write): Effect.Effect<
    Codec["Type"],
    Failure | Schema.SchemaError,
    HttpClient.HttpClient | Codec["DecodingServices"]
  > =>
    withBody("POST", path, body).pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(schema)));

/**
 * A repository API path together with the JSON body to send there.
 * @internal
 */
export interface Write {
  readonly path: string;
  readonly body: unknown;
}

/** Posts a JSON body to a repository API path, ignoring the response. */
const postTo = ({ path, body }: Write): Sent<void> =>
  withBody("POST", path, body).pipe(Effect.asVoid);

/** Patches a repository resource with a JSON body, ignoring the response. */
const patchAt = ({ path, body }: Write): Sent<void> =>
  withBody("PATCH", path, body).pipe(Effect.asVoid);

/**
 * Public entry for reading and decoding JSON from the repository API.
 * @internal
 */
export const getJson = getJsonOf;

/**
 * Public entry for creating something through the repository API without reading the answer.
 * @internal
 */
export const post = postTo;

/**
 * Public entry for updating something through the repository API without reading the answer.
 * @internal
 */
export const patch = patchAt;

/**
 * Public entry for posting to the repository API and decoding the JSON answer.
 * @internal
 */
export const postJson = postJsonOf;
