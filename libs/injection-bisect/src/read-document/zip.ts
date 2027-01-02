import { Array as Arr, Effect, Option, Result, Stream, pipe } from "effect";

import type { ReadError } from "#/document/index.ts";
import { ReadError as Unread, readErrorOf } from "#/document/index.ts";

import { hasFlag, viewOf } from "./cfb.ts";
import { unpackedStream } from "./unpack.ts";
import type { Spend } from "./unpack.ts";

/** @hime5 injection-bisect.zip.little-endian */
const LITTLE_ENDIAN = true;

/** @hime5 injection-bisect.zip.signature */
const SIGNATURE = {
  file: 67_324_752,
  item: 33_639_248,
  end: 101_010_256,
  locator: 117_853_008,
  longEnd: 101_075_792,
} as const;

/** @hime5 injection-bisect.zip.end */
const END = {
  size: 22,
  length: 12,
  start: 16,
  count: 10,
  comment: 20,
  longestComment: 65_535,
} as const;

/** @hime5 injection-bisect.zip.locator */
const LOCATOR = { size: 20, end: 8 } as const;

/** @hime5 injection-bisect.zip.long-end */
const LONG_END = {
  header: 12,
  recordSize: 4,
  count: 32,
  size: 40,
  start: 48,
  minSize: 56,
} as const;

/** @hime5 injection-bisect.zip.zip64-record-search-limit */
const ZIP64_RECORD_SEARCH_LIMIT = 1_048_576;

/** @hime5 injection-bisect.zip.central-header-offsets */
const CENTRAL_HEADER_OFFSETS = {
  size: 46,
  flags: 8,
  method: 10,
  packed: 20,
  unpacked: 24,
  name: 28,
  extra: 30,
  comment: 32,
  start: 42,
} as const;

/** @hime5 injection-bisect.zip.file */
const FILE = { size: 30, name: 26, extra: 28 } as const;

/** @hime5 injection-bisect.zip.extra */
const EXTRA = { long: 1, header: 4, length: 2, value: 8 } as const;

/** @hime5 injection-bisect.zip.in-extra */
const IN_EXTRA = 4_294_967_295;

/** @hime5 injection-bisect.zip.header-flag */
const HEADER_FLAG = { encrypted: 1 } as const;

/** @hime5 injection-bisect.zip.method */
const METHOD = { stored: 0, deflated: 8 } as const;

/** @hime5 injection-bisect.zip.start */
const START = 0;

/** @hime5 injection-bisect.zip.step */
const STEP = 1;

/** @hime5 injection-bisect.zip.no-entries */
const NO_ENTRIES = 0;

/** @hime5 injection-bisect.zip.no-bytes */
const NO_BYTES = 0;

/** @hime5 injection-bisect.zip.decoders */
const DECODERS = {
  strict: new TextDecoder("utf-8", { fatal: true }),
  latin1: new TextDecoder("latin1"),
} as const;

/** @hime5 injection-bisect.zip.numbers */
type Numbers = Readonly<Record<"short" | "int" | "long", (at: number) => number>>;

/** @hime5 injection-bisect.zip.file-in-zip */
export type FileInZip = Readonly<{
  name: string;
  size: number;
  read: (spend: Spend) => Effect.Effect<Uint8Array, ReadError>;
  drain: (spend: Spend) => Effect.Effect<void, ReadError>;
}>;

const numbersIn = (bytes: Uint8Array): Numbers => {
  const view = viewOf(bytes);
  return {
    short: (at) => view.getUint16(at, LITTLE_ENDIAN),
    int: (at) => view.getUint32(at, LITTLE_ENDIAN),
    long: (at) => Number(view.getBigUint64(at, LITTLE_ENDIAN)),
  };
};

const directoryFits = (numbers: Numbers, at: number): boolean => {
  const count = numbers.short(at + END.count);
  const size = numbers.int(at + END.length);
  const offset = numbers.int(at + END.start);
  if (count === NO_ENTRIES) {
    return size === NO_BYTES && offset === at;
  }
  const start = at - size;
  return start >= START && start >= offset && numbers.int(start) === SIGNATURE.item;
};

const endOf = (numbers: Numbers, length: number): Option.Option<number> => {
  if (length < END.size) {
    return Option.none();
  }
  const last = length - END.size;
  const first = Math.max(START, last - END.longestComment);
  const candidates = pipe(
    Array.from({ length: last - first + STEP }, (_unit, index) => last - index),
    Arr.filter((at) => numbers.int(at) === SIGNATURE.end),
  );
  const matchesComment = (at: number): boolean =>
    at + END.size + numbers.short(at + END.comment) === length;
  return Option.firstSomeOf([
    Arr.findFirst(candidates, (at) => directoryFits(numbers, at) && matchesComment(at)),
    Arr.findFirst(candidates, (at) => directoryFits(numbers, at)),
    Arr.findFirst(candidates, matchesComment),
    Arr.head(candidates),
  ]);
};

/** @hime5 injection-bisect.zip.directory */
type Directory = Readonly<{ start: number; shift: number; count: number }>;

const matchesZip64Record = (numbers: Numbers, locator: number, at: number): boolean =>
  at >= START &&
  at + LONG_END.minSize <= locator &&
  numbers.int(at) === SIGNATURE.longEnd &&
  at + LONG_END.header + numbers.long(at + LONG_END.recordSize) === locator;

const searchZip64Record = (
  numbers: Numbers,
  locator: number,
  from: number,
): Option.Option<number> => {
  const floor = Math.max(START, from - ZIP64_RECORD_SEARCH_LIMIT);
  let at = from;
  while (at >= floor) {
    if (matchesZip64Record(numbers, locator, at)) {
      return Option.some(at);
    }
    at -= STEP;
  }
  return Option.none();
};

const zip64RecordAt = (numbers: Numbers, locator: number): Option.Option<number> => {
  const beforeLocator = locator - LONG_END.minSize;
  const relative = numbers.long(locator + LOCATOR.end);
  const found = Arr.findFirst([beforeLocator, relative], (at) =>
    matchesZip64Record(numbers, locator, at),
  );
  if (Option.isSome(found)) {
    return found;
  }
  return searchZip64Record(numbers, locator, beforeLocator - STEP);
};

const directoryOf = (numbers: Numbers, end: number): Directory => {
  const { int, long, short } = numbers;
  const locator = end - LOCATOR.size;
  if (locator >= START && int(locator) === SIGNATURE.locator) {
    const record = zip64RecordAt(numbers, locator);
    if (Option.isSome(record)) {
      const at = record.value;
      const shift = at - long(locator + LOCATOR.end);
      return {
        start: long(at + LONG_END.start),
        shift,
        count: long(at + LONG_END.count),
      };
    }
  }
  const start = int(end + END.start);
  return {
    start,
    shift: end - int(end + END.length) - start,
    count: short(end + END.count),
  };
};

const longsAt = ({ short }: Numbers, from: number, to: number): number => {
  let at = from;
  while (at < to && short(at) !== EXTRA.long) {
    at += EXTRA.header + short(at + EXTRA.length);
  }
  return at + EXTRA.header;
};

const widened = (
  { long }: Numbers,
  values: readonly number[],
  extra: number,
): readonly number[] => {
  const wide: number[] = [];
  let at = extra;
  for (const value of values) {
    if (value === IN_EXTRA) {
      wide.push(long(at));
      at += EXTRA.value;
    } else {
      wide.push(value);
    }
  }
  return wide;
};

const nameIn = (bytes: Uint8Array): string =>
  Result.getOrElse(
    Result.try(() => DECODERS.strict.decode(bytes)),
    () => DECODERS.latin1.decode(bytes),
  );

/** @hime5 injection-bisect.zip.central-header */
type CentralHeader = Readonly<{
  name: string;
  flags: number;
  method: number;
  size: number;
  packed: number;
  start: number;
  next: number;
}>;

const itemAt = (bytes: Uint8Array, numbers: Numbers, at: number): CentralHeader => {
  const { short, int } = numbers;
  const name = at + CENTRAL_HEADER_OFFSETS.size;
  const extra = name + short(at + CENTRAL_HEADER_OFFSETS.name);
  const comment = extra + short(at + CENTRAL_HEADER_OFFSETS.extra);
  const [size = START, packed = START, start = START] = widened(
    numbers,
    [
      int(at + CENTRAL_HEADER_OFFSETS.unpacked),
      int(at + CENTRAL_HEADER_OFFSETS.packed),
      int(at + CENTRAL_HEADER_OFFSETS.start),
    ],
    longsAt(numbers, extra, comment),
  );
  return {
    name: nameIn(bytes.subarray(name, extra)),
    flags: short(at + CENTRAL_HEADER_OFFSETS.flags),
    method: short(at + CENTRAL_HEADER_OFFSETS.method),
    size,
    packed,
    start,
    next: comment + short(at + CENTRAL_HEADER_OFFSETS.comment),
  };
};

const packedIn = (
  bytes: Uint8Array,
  { short, int }: Numbers,
  { packed, start }: Pick<CentralHeader, "packed" | "start">,
): Option.Option<Uint8Array> =>
  pipe(
    Option.liftPredicate(start, (at) => int(at) === SIGNATURE.file),
    Option.map((at) => at + FILE.size + short(at + FILE.name) + short(at + FILE.extra)),
    Option.map((at) => bytes.subarray(at, at + packed)),
  );

const failed = (reason: string): Effect.Effect<never, ReadError> =>
  Effect.fail(Unread.make({ reason }));

const fileOf = (
  bytes: Uint8Array,
  numbers: Numbers,
  item: CentralHeader,
): Effect.Effect<Uint8Array, ReadError> =>
  Effect.try({ try: () => packedIn(bytes, numbers, item), catch: readErrorOf }).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => failed("not where the archive says"),
        onSome: Effect.succeed,
      }),
    ),
  );

const unzipped =
  ({ flags, method }: CentralHeader, spend: Spend) =>
  (packed: Uint8Array): Stream.Stream<Uint8Array, ReadError> => {
    if (hasFlag(HEADER_FLAG.encrypted)(flags)) {
      return Stream.fromEffect(failed("encrypted"));
    }
    if (method === METHOD.stored) {
      return Stream.fromEffect(spend(packed.length).pipe(Effect.as(packed)));
    }
    if (method === METHOD.deflated) {
      return unpackedStream({ bytes: packed, format: "deflate-raw" }, spend);
    }
    return Stream.fromEffect(failed(`packed with method ${method}, which cannot be unpacked here`));
  };

const plainOf =
  (header: CentralHeader, spend: Spend) =>
  (packed: Uint8Array): Effect.Effect<Uint8Array, ReadError> =>
    pipe(unzipped(header, spend)(packed), Stream.mkUint8Array);

const drainOf =
  (header: CentralHeader, spend: Spend) =>
  (packed: Uint8Array): Effect.Effect<void, ReadError> =>
    pipe(unzipped(header, spend)(packed), Stream.runDrain);

const filesIn = (
  bytes: Uint8Array,
  numbers: Numbers,
  end: number,
): Readonly<{ files: readonly FileInZip[]; expected: number }> => {
  const { start, shift, count } = directoryOf(numbers, end);
  const files: FileInZip[] = [];
  let at = start + shift;
  while (at < end && numbers.int(at) === SIGNATURE.item) {
    const listed = itemAt(bytes, numbers, at);
    const item = { ...listed, start: listed.start + shift };
    files.push({
      name: item.name,
      size: item.size,
      read: (spend) => fileOf(bytes, numbers, item).pipe(Effect.flatMap(plainOf(item, spend))),
      drain: (spend) => fileOf(bytes, numbers, item).pipe(Effect.flatMap(drainOf(item, spend))),
    });
    at = item.next;
  }
  return { files, expected: count };
};

export const isZip = (bytes: Uint8Array): boolean =>
  bytes.length > END.size && numbersIn(bytes).int(START) === SIGNATURE.file;

export const filesInZip = (bytes: Uint8Array): Effect.Effect<readonly FileInZip[], ReadError> =>
  Effect.try({
    try: () => {
      const numbers = numbersIn(bytes);
      return pipe(
        endOf(numbers, bytes.length),
        Option.map((end) => filesIn(bytes, numbers, end)),
      );
    },
    catch: readErrorOf,
  }).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => failed("invalid zip data: no directory at the end"),
        onSome: ({ files, expected }) => {
          if (expected > START && Arr.isReadonlyArrayEmpty(files)) {
            return failed("invalid zip data: no entries");
          }
          return Effect.succeed(files);
        },
      }),
    ),
  );
