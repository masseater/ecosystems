import { Array as Arr, Effect, Option, Redacted, Result, String as Str, pipe } from "effect";

import { GitHubError } from "#/presets/audit-workflows/github.ts";
import type { GitHubEffect, NamedRef, RepoRefs } from "#/presets/audit-workflows/github.ts";
import { lsRefsRequest, parseLsRefs } from "#/presets/git-protocol/index.ts";
import type { RemoteRef } from "#/presets/git-protocol/index.ts";

import { NOT_FOUND, isOk, unexpected } from "./rest.ts";
import type { Session } from "./rest.ts";
import { AGENT } from "./transport.ts";
import type { Reply } from "./transport.ts";

/** @hime5 fu4.audit-workflows-refs.heads-prefix Ref prefix that marks branches. */
const HEADS = "refs/heads/";

/** @hime5 fu4.audit-workflows-refs.tags-prefix Ref prefix that marks tags. */
const TAGS = "refs/tags/";

/** @hime5 fu4.audit-workflows-refs.peeled-suffix Suffix git adds to an annotated tag's ref when advertising the commit it points to. */
const PEELED = "^{}";

/** @hime5 fu4.audit-workflows-refs.slice-start Offset from which a peeled tag's name is sliced. */
const START = 0;

/** @hime5 fu4.audit-workflows-refs.ls-refs-request Git protocol v2 ls-refs request body sent to list a repository's refs. */
const REQUEST = lsRefsRequest(AGENT);

const basic = (token: Redacted.Redacted): string =>
  `Basic ${Buffer.from(`x-access-token:${Redacted.value(token)}`).toString("base64")}`;

const named =
  (prefix: string) =>
  (refs: readonly RemoteRef[]): readonly NamedRef[] =>
    pipe(
      refs,
      Arr.filter((ref) => Str.startsWith(prefix)(ref.name)),
      Arr.map((ref) => ({ name: Str.slice(prefix.length)(ref.name), commit: ref.oid })),
    );

const isPeeled = (tag: NamedRef): boolean => Str.endsWith(PEELED)(tag.name);

const unpeeled = (tag: NamedRef): NamedRef => {
  if (!isPeeled(tag)) {
    return tag;
  }
  return { name: Str.slice(START, tag.name.length - PEELED.length)(tag.name), commit: tag.commit };
};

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

const refsOf = (refs: readonly RemoteRef[]): RepoRefs => ({
  branches: named(HEADS)(refs),
  tags: tagsOf(refs),
});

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

/** @hime5 fu4.audit-workflows-refs.unauthorized HTTP status that makes the ref listing retry without credentials. */
const UNAUTHORIZED = 401;

/** @hime5 fu4.audit-workflows-refs.protocol-header Header that asks the git server for protocol version 2. */
const PROTOCOL = { "Git-Protocol": "version=2" } as const;

const upload =
  (session: Session, url: string) =>
  (headers: Readonly<Record<string, string>>): GitHubEffect<Reply> =>
    session.transport({
      method: "POST",
      url,
      headers: { ...PROTOCOL, ...headers },
      body: Option.some({ bytes: REQUEST, type: "application/x-git-upload-pack-request" }),
    });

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
