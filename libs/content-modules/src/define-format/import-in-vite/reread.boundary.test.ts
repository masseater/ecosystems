import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { toJson } from "@r_masseater/quinvaro";
import { Array as Arr, Effect, FileSystem, Path, Schedule, pipe } from "effect";
import { createServer } from "vite-plus";

import { vitePlugin } from "./plugin.ts";

/** @hime5 content-modules.test.reread.part-extension */
const PART = ".part";

/** @hime5 content-modules.test.reread.names-format */
const namesFormat = vitePlugin({
  name: "names",
  extension: ".names",
  unreadable: "export {};",
  read: Effect.fn(function* read({ path: source }) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const names = yield* fs.readDirectory(path.dirname(source));
    const parts = pipe(
      names,
      Arr.filter((name) => path.extname(name) === PART),
    );
    return { code: `export default ${toJson(parts)};`, declaration: ["export default [];"] };
  }, Effect.orDie),
});

const servedFrom = (root: string): ReturnType<typeof createServer> =>
  createServer({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [namesFormat],
    server: { middlewareMode: true, ws: false },
  });

const importedFrom = Effect.fn(function* importedFrom(root: string, source: string) {
  const server = yield* Effect.acquireRelease(
    Effect.promise(() => servedFrom(root)),
    (running) => Effect.promise(() => running.close()),
  );
  const imported = Effect.promise(() => server.ssrLoadModule(source)).pipe(
    Effect.map((module) => toJson(module["default"])),
  );
  return { imported };
});

/** @hime5 content-modules.test.reread.names-root */
const namesRoot = Effect.gen(function* namesRoot() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* Effect.flatMap(fs.makeTempDirectoryScoped(), fs.realPath);
  const source = path.join(root, "all.names");
  yield* fs.writeFileString(source, "all");
  yield* fs.writeFileString(path.join(root, `one${PART}`), "");
  return { root, source, second: path.join(root, `two${PART}`) };
});

/** @hime5 content-modules.test.reread.before-and-after */
const beforeAndAfter = Effect.gen(function* beforeAndAfter() {
  const fs = yield* FileSystem.FileSystem;
  const { root, source, second } = yield* namesRoot;
  const { imported } = yield* importedFrom(root, source);
  const before = yield* imported;
  yield* fs.writeFileString(second, "");
  const after = yield* imported.pipe(
    Effect.repeat({
      schedule: Schedule.spaced("50 millis"),
      until: (now) => now !== before,
    }),
    Effect.timeout("4 seconds"),
  );
  return [before, after];
}).pipe(Effect.scoped);

/** @hime5 content-modules.test.reread.declaration-ignored */
const declarationIgnored = Effect.gen(function* declarationIgnored() {
  const [fs, path] = yield* Effect.all([FileSystem.FileSystem, Path.Path], { concurrency: 1 });
  const root = yield* Effect.flatMap(fs.makeTempDirectoryScoped(), fs.realPath);
  const source = path.join(root, "all.NAMES");
  yield* fs.writeFileString(source, "all");
  const server = yield* Effect.acquireRelease(
    Effect.promise(() => servedFrom(root)),
    (running) => Effect.promise(() => running.close()),
  );
  yield* Effect.promise(() => server.ssrLoadModule(source));
  const changed: string[] = [];
  server.watcher.on("change", (file: string) => {
    changed.push(file);
  });
  server.watcher.emit("add", path.join(root, "unseen.d.Names.ts"));

  expect(changed).toStrictEqual([]);
}).pipe(Effect.scoped);

layer(nodeServices, { excludeTestServices: true })("a format that lists a directory", (it) => {
  it.effect("is read again when a file appears in the directory", () =>
    Effect.gen(function* rereads() {
      const read = yield* beforeAndAfter;

      expect(read).toStrictEqual(['["one.part"]', '["one.part","two.part"]']);
    }),
  );

  it.effect(
    "ignores a declaration file whether or not its source was read, regardless of case",
    () => declarationIgnored,
  );
});
