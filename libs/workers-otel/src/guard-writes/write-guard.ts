import { Option, pipe } from "effect";

/**
 * HTTP methods that only read, so a request with one of them changes nothing and needs no write
 * guard.
 * @hime5 workers-otel.write-guard.read-methods
 */
const READS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Matches a content type that declares a JSON body, with or without parameters, which a browser
 * cannot send cross-site without a preflight.
 * @hime5 workers-otel.write-guard.json-content-type
 */
const JSON_BODY = /^application\/json[\t ]*(?:;|$)/iu;

/** Reads a request header that may be absent. */
const headerOf = (request: Request, name: string): Option.Option<string> =>
  Option.fromNullishOr(request.headers.get(name));

/** Tells whether a request uses a method that can change state. */
const writes = (request: Request): boolean => !READS.has(request.method);

/**
 * Detects a state-changing request whose Origin header names a different site, which a worker
 * refuses to stop cross-site request forgery.
 */
export const writesFromAnotherSite = (request: Request): boolean =>
  writes(request) &&
  pipe(
    headerOf(request, "origin"),
    Option.exists((origin) => origin !== new URL(request.url).origin),
  );

/**
 * Detects a state-changing request that does not declare a JSON body, which a form on another site
 * could send without a preflight.
 */
export const writesWithoutJson = (request: Request): boolean =>
  writes(request) &&
  !pipe(
    headerOf(request, "content-type"),
    Option.exists((type) => JSON_BODY.test(type)),
  );
