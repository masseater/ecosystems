import type { Schema } from "effect";
import { Effect, Option, Redacted, Record as Rec } from "effect";

import { GitHubError } from "#/presets/audit-workflows/github.ts";
import type { GitHubEffect } from "#/presets/audit-workflows/github.ts";

import type { Endpoints } from "./endpoints.ts";
import type { Reply, Transport } from "./transport.ts";

/**
 * GitHub REST API version pinned in every request header.
 * @hime5 fu4.audit-workflows-rest.api-version
 */
const API_VERSION = "2022-11-28";

/**
 * Lowest HTTP status counted as success.
 * @hime5 fu4.audit-workflows-rest.ok-floor
 */
const OK_FLOOR = 200;

/**
 * First HTTP status past the success range.
 * @hime5 fu4.audit-workflows-rest.ok-ceiling
 */
const OK_CEILING = 300;

/**
 * HTTP status GitHub answers for a missing repository or resource, treated as absent rather than an
 * error.
 * @hime5 fu4.audit-workflows-rest.not-found
 */
export const NOT_FOUND = 404;

/** Authenticated connection to a GitHub host used for audit requests. */
export interface Session {
  readonly endpoints: Endpoints;
  readonly token: Redacted.Redacted;
  readonly transport: Transport;
}

/** Parser that turns a response body into a validated value. */
export type Decode<Value> = (text: string) => Effect.Effect<Value, Schema.SchemaError>;

/**
 * Turns response bytes into text before decoding JSON.
 * @hime5 fu4.audit-workflows-rest.utf8-decoder
 */
const decoder = new TextDecoder();

/** Tells whether a reply has a 2xx status. */
export const isOk = (reply: Reply): boolean =>
  reply.status >= OK_FLOOR && reply.status < OK_CEILING;

/** Builds the error for a reply with a status the audit cannot handle. */
export const unexpected =
  (url: string) =>
  (reply: Reply): GitHubError =>
    GitHubError.make({ message: `GitHub responded with ${reply.status} for ${url}` });

/** Sends an authenticated GET to the GitHub REST API with query parameters. */
export const apiGet =
  (session: Session) =>
  (path: string, query: Readonly<Record<string, string>>): GitHubEffect<Reply> => {
    const url = new URL(`${session.endpoints.api}${path}`);
    for (const [name, value] of Rec.toEntries(query)) {
      url.searchParams.set(name, value);
    }
    return session.transport({
      method: "GET",
      url: url.href,
      headers: {
        Authorization: `Bearer ${Redacted.value(session.token)}`,
        "X-GitHub-Api-Version": API_VERSION,
        Accept: "application/vnd.github+json",
      },
      body: Option.none(),
    });
  };

/** Decodes a successful reply's body, failing on non-2xx statuses or invalid content. */
export const decoded =
  <Value>(decode: Decode<Value>) =>
  (reply: Reply): GitHubEffect<Value> => {
    if (!isOk(reply)) {
      return Effect.fail(unexpected("the GitHub API")(reply));
    }
    return decode(decoder.decode(reply.bytes)).pipe(
      Effect.mapError((issue) => GitHubError.make({ message: issue.message })),
    );
  };

/** Reads a reply, turning a 404 into an absent value. */
export const unlessMissing =
  <Value>(read: (reply: Reply) => GitHubEffect<Value>) =>
  (reply: Reply): GitHubEffect<Option.Option<Value>> => {
    if (reply.status === NOT_FOUND) {
      return Effect.succeedNone;
    }
    return Effect.asSome(read(reply));
  };
