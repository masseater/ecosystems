import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import {
  Array as Arr,
  ConfigProvider,
  Effect,
  FileSystem,
  Number as Num,
  Order,
  Path,
  Ref,
  Schema,
} from "effect";
import type { PlatformError } from "effect";

import { localDirectory } from "./directory.ts";

/** @hime5 node-repo.test.local-state.keep-local-state.place */
const PLACE = { owner: "my-tool", name: "catalog-1.4.0" };

/** @hime5 node-repo.test.local-state.keep-local-state.earlier-file */
const EARLIER_FILE = "first.txt";

/** @hime5 node-repo.test.local-state.keep-local-state.later-file */
const LATER_FILE = "second.txt";

/** @hime5 node-repo.test.local-state.keep-local-state.no-attempt */
const NO_ATTEMPT = 0;

/** @hime5 node-repo.test.local-state.keep-local-state.lost-attempt */
const LOST_ATTEMPT = 1;

const taggedError = Schema.TaggedError;

class ConnectionLost extends taggedError<ConnectionLost, { readonly brand: unique symbol }>()(
  "ConnectionLost",
  {},
) {}

type Kept<Value> = Effect.Effect<
  Value,
  ConnectionLost | PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
>;

/** @hime5 node-repo.test.local-state.keep-local-state.download */
type Download = (into: string) => Kept<void>;

/** @hime5 node-repo.test.local-state.keep-local-state.solutions */
const CATALOG_SOLUTIONS = {
  correct: (download: Download): Kept<string> => localDirectory({ ...PLACE, fill: download }),
  fillsLater: Effect.fn(function* fillsLater(download: Download) {
    const fs = yield* FileSystem.FileSystem;
    const directory = yield* localDirectory(PLACE);
    const files = yield* fs.readDirectory(directory);
    if (Arr.isReadonlyArrayEmpty(files)) {
      yield* download(directory);
    }
    return directory;
  }),
};

const keptBy = Effect.fn(function* keptBy(solution: (download: Download) => Kept<string>) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const attempts = yield* Ref.make(NO_ATTEMPT);
  const catalog = solution((into) =>
    Effect.gen(function* download() {
      const attempt = yield* Ref.updateAndGet(attempts, Num.increment);
      yield* fs.writeFileString(path.join(into, EARLIER_FILE), "");
      if (attempt === LOST_ATTEMPT) {
        return yield* ConnectionLost.make({});
      }
      return yield* fs.writeFileString(path.join(into, LATER_FILE), "");
    }),
  );
  const root = yield* fs.makeTempDirectoryScoped();
  const files = yield* catalog.pipe(
    Effect.catchTag("ConnectionLost", () => Effect.void),
    Effect.andThen(catalog),
    Effect.flatMap((directory) => fs.readDirectory(directory)),
    Effect.provideService(
      ConfigProvider.ConfigProvider,
      ConfigProvider.fromUnknown({ XDG_CACHE_HOME: root }),
    ),
  );
  return Arr.sort(files, Order.String);
}, Effect.scoped);

layer(nodeServices)("skill task: keep-local-state", (it) => {
  it.effect("the correct solution never shows a directory that is not complete", () =>
    Effect.gen(function* correct() {
      const files = yield* keptBy(CATALOG_SOLUTIONS.correct);

      expect(files).toStrictEqual([EARLIER_FILE, LATER_FILE]);
    }),
  );

  it.effect("filling the directory later leaves half of the files for good", () =>
    Effect.gen(function* fillsLater() {
      const files = yield* keptBy(CATALOG_SOLUTIONS.fillsLater);

      expect(files).toStrictEqual([EARLIER_FILE]);
    }),
  );
});
