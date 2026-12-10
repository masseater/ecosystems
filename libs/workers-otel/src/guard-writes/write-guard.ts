import { Array as Arr, Option, String as Str, pipe } from "effect";

/** @hime5 workers-otel.write-guard.read-methods */
const READS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);

/** @hime5 workers-otel.write-guard.json-content-type */
const JSON_MEDIA_TYPE = "application/json";

const isJsonContentType = (contentType: string): boolean =>
  pipe(
    Str.split(contentType, ";"),
    Arr.head,
    Option.exists((essence) => Str.toLowerCase(Str.trim(essence)) === JSON_MEDIA_TYPE),
  );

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
  writes(request) && !pipe(headerOf(request, "content-type"), Option.exists(isJsonContentType));
