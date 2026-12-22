import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Array as Arr, Effect, FileSystem, Path, Record as Rec, pipe } from "effect";

import { copiesOf } from "./copies.ts";

/** @hime5 tarquelo.test.copies.generated */
const GENERATED = ["Note", "NOTE_ORIGIN"];

const copiesIn = Effect.fn(function* copiesIn(files: Readonly<Record<string, string>>) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  yield* Effect.forEach(
    Rec.toEntries(files),
    ([name, source]) => {
      const file = path.join(root, name);
      return fileSystem
        .makeDirectory(path.dirname(file), { recursive: true })
        .pipe(Effect.andThen(fileSystem.writeFileString(file, source)));
    },
    { concurrency: 1 },
  );
  const found = yield* copiesOf(path.join(root, "protocol.rs"), GENERATED);
  return pipe(
    found,
    Arr.map(({ file, line }) => `${path.relative(root, file)}:${String(line)}`),
  );
}, Effect.scoped);

layer(nodeServices)("hand-written copies", (it) => {
  it.effect("a declaration with a generated name is found with its line", () =>
    Effect.gen(function* found() {
      const copies = yield* copiesIn({
        "protocol.rs": "pub struct Note;\n",
        "model.rs": "use serde::Serialize;\n\npub struct Note {\n}\n",
        "sync/state.rs": 'pub(crate) const NOTE_ORIGIN: &str = "x";\n  enum Note {}\n',
      });

      expect(copies).toStrictEqual(["model.rs:3", "sync/state.rs:1", "sync/state.rs:2"]);
    }),
  );

  it.effect("a use, an impl, a function, a comment and a string are not declarations", () =>
    Effect.gen(function* unrelated() {
      const copies = yield* copiesIn({
        "lib.rs": "pub mod protocol;\npub struct Other;\npub const fn note() -> u8 { 1 }\n",
        "notes.rs": "use crate::protocol::Note;\nimpl Note {}\nfn note(note: &Note) {}\n",
        "text.rs": '/*\npub struct Note {}\n*/\nconst EXAMPLE: &str = "\nstruct Note;\n";\n',
      });

      expect(copies).toStrictEqual([]);
    }),
  );
});
