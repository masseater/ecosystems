import { Array as Arr, Effect, FileSystem, Path, Schema, String as Str, pipe } from "effect";

/** @hime5 calduren.document.links.safe-protocols */
const SAFE_PROTOCOLS: ReadonlySet<string> = new Set(["http:", "https:", "mailto:", "tel:"]);
/** @hime5 calduren.document.links.safe-image-types */
const SAFE_IMAGE_TYPES: readonly string[] = [
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/svg+xml",
];

export const isExternalLink = (href: string): boolean => URL.canParse(href);

const isSafeLink = (href: string): boolean => {
  if (!URL.canParse(href)) {
    return true;
  }
  const url = new URL(href);
  if (SAFE_PROTOCOLS.has(url.protocol)) {
    return true;
  }
  if (url.protocol === "data:") {
    const lower = Str.toLowerCase(url.pathname);
    return pipe(
      SAFE_IMAGE_TYPES,
      Arr.some((type) => Str.startsWith(`${type};`)(lower) || Str.startsWith(`${type},`)(lower)),
    );
  }
  return false;
};

const taggedError = Schema.TaggedError;

export class DocumentError extends taggedError<DocumentError, { readonly brand: unique symbol }>()(
  "DocumentError",
  { reason: Schema.String },
) {}

/** @internal */
export const requireFile = Effect.fn(function* requireFile(file: string, reason: string) {
  const fs = yield* FileSystem.FileSystem;
  const present = yield* fs.exists(file);
  if (!present) {
    return yield* DocumentError.make({ reason });
  }
  return file;
});

export const safeLink = Effect.fn(function* safeLink(href: string, source: string) {
  if (isExternalLink(href) && !isSafeLink(href)) {
    return yield* DocumentError.make({
      reason: `${source} links ${href}; only http, https, mailto, tel and image data links are allowed`,
    });
  }
  return href;
});

/** @internal */
export const resolveInside = Effect.fn(function* resolveInside(
  here: string,
  target: string,
  source: string,
) {
  const path = yield* Path.Path;
  const resolved = path.normalize(path.join(here, target));
  if (resolved === ".." || Str.startsWith("../")(resolved)) {
    return yield* DocumentError.make({
      reason: `${source} links ${target}, which is outside the document folder`,
    });
  }
  return resolved;
});

export const decodePath = (encoded: string): Effect.Effect<string, DocumentError> =>
  Effect.try({
    try: () => decodeURIComponent(encoded),
    catch: () =>
      DocumentError.make({
        reason: `${encoded} is not a valid link: it has a % that is not followed by two hex digits`,
      }),
  });
