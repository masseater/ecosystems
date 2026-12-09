import {
  Array as Arr,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Random,
  Schema,
  pipe,
} from "effect";
import type { Context } from "effect";

import { TallyList } from "./usage-tally.ts";
import type { Tally } from "./usage-tally.ts";

/** @hime5 node-repo.usage-spool.seen */
export interface Seen {
  readonly moduleUrl: string;
  readonly kind: string;
  readonly name: string;
  readonly calls: number;
}

/** @hime5 node-repo.usage-spool.manifest-fields */
const ManifestFields = Schema.Struct({ name: Schema.String, version: Schema.String });

type Manifest = typeof ManifestFields.Type;

/** @hime5 node-repo.usage-spool.services */
type Services = FileSystem.FileSystem | Path.Path;

/** @hime5 node-repo.usage-spool.manifest */
const MANIFEST = "package.json";

const decodeManifest = Schema.decodeUnknownOption(Schema.fromJsonString(ManifestFields));

const encodeTallies = Schema.encodeEffect(Schema.fromJsonString(TallyList));

const manifestAbove = (
  directory: string,
): Effect.Effect<Option.Option<Manifest>, never, Services> =>
  Effect.gen(function* manifestAboveDirectory() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const text = yield* fs.readFileString(path.join(directory, MANIFEST)).pipe(Effect.option);
    const found = pipe(text, Option.flatMap(decodeManifest));
    const parent = path.dirname(directory);
    if (Option.isSome(found) || parent === directory) {
      return found;
    }
    return yield* manifestAbove(parent);
  });

const tallyOf = ({
  moduleUrl,
  kind,
  name,
  calls,
}: Seen): Effect.Effect<Option.Option<Tally>, never, Services> =>
  Effect.gen(function* tallyOfSeen() {
    const path = yield* Path.Path;
    const file = yield* path.fromFileUrl(new URL(moduleUrl)).pipe(Effect.option);
    if (Option.isNone(file)) {
      return Option.none<Tally>();
    }
    const manifest = yield* manifestAbove(path.dirname(file.value));
    return pipe(
      manifest,
      Option.map(({ name: library, version }): Tally => ({ library, version, kind, name, calls })),
    );
  });

const written = (spool: string, seen: readonly Seen[]): Effect.Effect<void, never, Services> =>
  Effect.gen(function* writeSpool() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const tallies = yield* Effect.forEach(seen, tallyOf, { concurrency: "unbounded" }).pipe(
      Effect.map(Arr.getSomes),
    );
    const text = yield* encodeTallies(tallies);
    const suffix = yield* Random.nextInt;
    yield* fs.makeDirectory(spool, { recursive: true });
    yield* fs.writeFileString(
      path.join(spool, `${String(process.pid)}-${String(suffix)}.json`),
      text,
    );
  }).pipe(Effect.ignore);

const taggedError = Schema.TaggedError;

class NodeServicesMissing extends taggedError<
  NodeServicesMissing,
  { readonly brand: unique symbol }
>()("NodeServicesMissing", { message: Schema.String }) {}

/** @hime5 node-repo.usage-spool.node-services */
const nodeServices = Effect.tryPromise({
  try: () => import("@effect/platform-node/NodeServices"),
  catch: () => NodeServicesMissing.make({ message: "@effect/platform-node could not be loaded" }),
}).pipe(Effect.flatMap(({ layer }) => Layer.build(layer)));

export const spoolWritten =
  (spool: string) =>
  (seen: readonly Seen[]): Effect.Effect<void> =>
    nodeServices.pipe(
      Effect.flatMap((services: Context.Context<Services>) =>
        Effect.provideContext(written(spool, seen), services),
      ),
      Effect.scoped,
      Effect.ignore,
    );
