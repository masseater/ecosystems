import { Array as Arr, Effect, Option, Redacted, Result, String as Str, pipe } from "effect";

import { GitHubError } from "#/presets/audit-workflows/github.ts";
import type { GitHubEffect, NamedRef, RepoRefs } from "#/presets/audit-workflows/github.ts";
import { lsRefsRequest, parseLsRefs } from "#/presets/git-protocol/index.ts";
import type { RemoteRef } from "#/presets/git-protocol/index.ts";

import { NOT_FOUND, isOk, unexpected } from "./rest.ts";
import type { Session } from "./rest.ts";
import { AGENT } from "./transport.ts";
import type { Reply } from "./transport.ts";

/**
 * Ref prefix that marks branches.
 * @hime5 fu4.audit-workflows-refs.heads-prefix
 */
const HEADS = "refs/heads/";

/**
 * Ref prefix that marks tags.
 * @hime5 fu4.audit-workflows-refs.tags-prefix
 */
const TAGS = "refs/tags/";

/**
 * Suffix git adds to an annotated tag's ref when advertising the commit it points to.
 * @hime5 fu4.audit-workflows-refs.peeled-suffix
 */
const PEELED = "^{}";

/**
 * Offset from which a peeled tag's name is sliced.
 * @hime5 fu4.audit-workflows-refs.slice-start
 */
const START = 0;

/**
 * Git protocol v2 ls-refs request body sent to list a repository's refs.
 * @hime5 fu4.audit-workflows-refs.ls-refs-request
 */
const REQUEST = lsRefsRequest(AGENT);

/** Builds a Basic authorization header carrying the token as git credentials. */
const basic = (token: Redacted.Redacted): string =>
  `Basic ${Buffer.from(`x-access-token:${Redacted.value(token)}`).toString("base64")}`;

/** Keeps refs under a prefix and strips the prefix from their names. */
const named =
  (prefix: string) =>
  (refs: readonly RemoteRef[]): readonly NamedRef[] =>
    pipe(
      refs,
      Arr.filter((ref) => Str.startsWith(prefix)(ref.name)),
      Arr.map((ref) => ({ name: Str.slice(prefix.length)(ref.name), commit: ref.oid })),
    );

/** Tells whether a tag ref is the peeled commit entry of an annotated tag. */
const isPeeled = (tag: NamedRef): boolean => Str.endsWith(PEELED)(tag.name);

/** Strips the peeled suffix from a tag name. */
const unpeeled = (tag: NamedRef): NamedRef => {
  if (!isPeeled(tag)) {
    return tag;
  }
  return { name: Str.slice(START, tag.name.length - PEELED.length)(tag.name), commit: tag.commit };
};

/** Lists tags with the commit each points to, preferring the peeled commit of annotated tags. */
const tagsOf = (refs: readonly RemoteRef[]): readonly NamedRef[] => {
  const all = named(TAGS)(refs);
  const annotated = new Set(
    pipe(
      all,
      Arr.filter(isPeeled),
      Arr.map((tag) => unpeeled(tag).name),
    ),
  );
  return pipe(
    all,
    Arr.filter((tag) => isPeeled(tag) || !annotated.has(tag.name)),
    Arr.map(unpeeled),
  );
};

/** Splits advertised refs into branches and tags. */
const refsOf = (refs: readonly RemoteRef[]): RepoRefs => ({
  branches: named(HEADS)(refs),
  tags: tagsOf(refs),
});

/** Parses an ls-refs reply, treating 404 as a missing repository. */
const parsed =
  (url: string) =>
  (reply: Reply): GitHubEffect<Option.Option<RepoRefs>> => {
    if (reply.status === NOT_FOUND) {
      return Effect.succeedNone;
    }
    if (!isOk(reply)) {
      return Effect.fail(unexpected(url)(reply));
    }
    return Result.match(parseLsRefs(reply.bytes), {
      onFailure: (message) => Effect.fail(GitHubError.make({ message })),
      onSuccess: (refs) => Effect.succeedSome(refsOf(refs)),
    });
  };

/**
 * HTTP status that makes the ref listing retry without credentials.
 * @hime5 fu4.audit-workflows-refs.unauthorized
 */
const UNAUTHORIZED = 401;

/**
 * Header that asks the git server for protocol version 2.
 * @hime5 fu4.audit-workflows-refs.protocol-header
 */
const PROTOCOL = { "Git-Protocol": "version=2" } as const;

/** Posts the ls-refs request to a repository's git-upload-pack endpoint. */
const upload =
  (session: Session, url: string) =>
  (headers: Readonly<Record<string, string>>): GitHubEffect<Reply> =>
    session.transport({
      method: "POST",
      url,
      headers: { ...PROTOCOL, ...headers },
      body: Option.some({ bytes: REQUEST, type: "application/x-git-upload-pack-request" }),
    });

/**
 * Lists a repository's branches and tags over git smart HTTP, falling back to anonymous access when
 * the token is refused.
 */
export const listRefs =
  (session: Session) =>
  (slug: string): GitHubEffect<Option.Option<RepoRefs>> => {
    const url = `${session.endpoints.web}/${slug}.git/git-upload-pack`;
    const send = upload(session, url);
    return send({ Authorization: basic(session.token) }).pipe(
      Effect.filterOrElse(
        (reply) => reply.status !== UNAUTHORIZED,
        () => send({}),
      ),
      Effect.flatMap(parsed(url)),
    );
  };
