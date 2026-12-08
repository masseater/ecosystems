import { Option, pipe } from "effect";

/** @hime5 workers-otel.write-guard.read-methods HTTP methods that only read, so a request with one of them changes nothing and needs no write guard. */
const READS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);

/** @hime5 workers-otel.write-guard.json-content-type Matches a content type that declares a JSON body, with or without parameters, which a browser cannot send cross-site without a preflight. */
const JSON_BODY = /^application\/json[\t ]*(?:;|$)/iu;

const headerOf = (request: Request, name: string): Option.Option<string> =>
  Option.fromNullishOr(request.headers.get(name));

const writes = (request: Request): boolean => !READS.has(request.method);

export const writesFromAnotherSite = (request: Request): boolean =>
  writes(request) &&
  pipe(
    headerOf(request, "origin"),
    Option.exists((origin) => origin !== new URL(request.url).origin),
  );

export const writesWithoutJson = (request: Request): boolean =>
  writes(request) &&
  !pipe(
    headerOf(request, "content-type"),
    Option.exists((type) => JSON_BODY.test(type)),
  );
