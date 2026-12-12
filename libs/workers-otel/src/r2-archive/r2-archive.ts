import { Array as Arr, DateTime, Effect, Option, Schema, String as Str, pipe } from "effect";

/** @hime5 workers-otel.r2-archive.ndjson-content-type */
export const NDJSON_CONTENT_TYPE = "application/x-ndjson";

/** @hime5 workers-otel.r2-archive.gzip-content-encoding */
export const GZIP_CONTENT_ENCODING = "gzip";

/** @hime5 workers-otel.r2-archive.zero */
const ZERO = 0;

/** @hime5 workers-otel.r2-archive.one */
const ONE = 1;

/** @hime5 workers-otel.r2-archive.two */
const TWO = 2;

/** @hime5 workers-otel.r2-archive.four */
const FOUR = 4;

/** @hime5 workers-otel.r2-archive.slash */
const SLASH = "/";

/** @hime5 workers-otel.r2-archive.newline */
const NEWLINE = "\n";

/** @hime5 workers-otel.r2-archive.encoder */
const encoder = new TextEncoder();

const encodeJsonText = Schema.encodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

/** @hime5 workers-otel.r2-archive.archive-key-input */
export interface ArchiveKeyInput {
  readonly prefix: string;
  readonly timestampMs: number;
  readonly batchId: string;
}

/** @hime5 workers-otel.r2-archive.r2-archive-http-metadata */
export interface R2ArchiveHttpMetadata {
  readonly contentType: string;
  readonly contentEncoding: string;
}

/** @hime5 workers-otel.r2-archive.r2-bucket-like */
export interface R2BucketLike {
  readonly put: (
    key: string,
    value: Uint8Array,
    options?: Readonly<{ httpMetadata?: R2ArchiveHttpMetadata }>,
  ) => Promise<unknown>;
}

/** @hime5 workers-otel.r2-archive.archive-write-result */
export interface ArchiveWriteResult {
  readonly key: string;
  readonly eventCount: number;
  readonly byteLength: number;
}

const trimSlashes = (value: string): string => {
  let current = value;
  while (Str.startsWith(SLASH)(current)) {
    current = Str.slice(ONE)(current);
  }
  while (Str.endsWith(SLASH)(current)) {
    current = Str.slice(ZERO, current.length - ONE)(current);
  }
  return current;
};

const formatUtcDate = (timestampMs: number): string => {
  const parts = DateTime.toPartsUtc(DateTime.makeUnsafe(timestampMs));
  const year = Str.padStart(FOUR, "0")(String(parts.year));
  const month = Str.padStart(TWO, "0")(String(parts.month));
  const day = Str.padStart(TWO, "0")(String(parts.day));
  return `${year}${month}${day}`;
};

export const archiveObjectKey = ({ prefix, timestampMs, batchId }: ArchiveKeyInput): string => {
  const cleanedPrefix = trimSlashes(prefix);
  const datePart = formatUtcDate(timestampMs);
  const fileName = `${timestampMs}-${batchId}.ndjson.gz`;
  if (cleanedPrefix.length > ZERO) {
    return `${cleanedPrefix}/${datePart}/${fileName}`;
  }
  return `${datePart}/${fileName}`;
};

export const encodeNdjsonLines = (events: readonly unknown[]): string => {
  if (Arr.isReadonlyArrayEmpty(events)) {
    return "";
  }
  return `${pipe(
    events,
    Arr.map((event) =>
      pipe(
        encodeJsonText(event),
        Option.getOrElse(() => "null"),
      ),
    ),
    Arr.join(NEWLINE),
  )}${NEWLINE}`;
};

export const compressNdjsonBatch = (events: readonly unknown[]): Promise<Uint8Array> => {
  const raw = encoder.encode(encodeNdjsonLines(events));
  const compressed = new Blob([raw]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(compressed).arrayBuffer().then((buffer) => new Uint8Array(buffer));
};

export const writeArchiveBatch = (
  bucket: R2BucketLike,
  options: ArchiveKeyInput,
  events: readonly unknown[],
): Promise<ArchiveWriteResult> =>
  Effect.gen(function* writeBatch() {
    const key = archiveObjectKey(options);
    const bytes = yield* Effect.promise(() => compressNdjsonBatch(events));
    yield* Effect.promise(() =>
      bucket.put(key, bytes, {
        httpMetadata: {
          contentType: NDJSON_CONTENT_TYPE,
          contentEncoding: GZIP_CONTENT_ENCODING,
        },
      }),
    );
    return {
      key,
      eventCount: events.length,
      byteLength: bytes.byteLength,
    };
  }).pipe(Effect.runPromise);
