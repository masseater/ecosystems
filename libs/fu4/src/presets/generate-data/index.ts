import { Array as Arr, Effect, FileSystem, Path, Record as Rec, Schema, pipe } from "effect";

import { actionVocabulary } from "./action-schema.ts";
import { availability } from "./availability.ts";
import { contexts } from "./contexts.ts";
import { permissions } from "./permissions.ts";
import { popularActions } from "./popular.ts";
import { runners } from "./runners.ts";
import { shells } from "./shells.ts";
import { webhooks } from "./webhooks.ts";
import { zizmorData } from "./zizmor.ts";

/**
 * Spaces each level of the generated JSON data files is indented by.
 * @hime5 fu4.generate-data.indent
 */
const INDENT = 2;

/** Writes a value as indented JSON text. */
const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown, { space: INDENT }));

/**
 * Fetches the GitHub Actions reference data the rules need and writes it as JSON files.
 * @internal
 */
export const generateData = Effect.fn("fu4.generate-data")(function* generateData(output: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const data = yield* Effect.all(
    {
      "availability.json": availability,
      "contexts.json": contexts,
      "webhooks.json": webhooks,
      "popular-actions.json": popularActions,
      "permissions.json": permissions,
      "shells.json": shells,
      "runners.json": runners,
      "action.json": actionVocabulary,
      zizmor: zizmorData,
    },
    { concurrency: "unbounded" },
  );
  const { zizmor, ...shared } = data;
  yield* fileSystem.makeDirectory(path.join(output, "zizmor"), { recursive: true });
  yield* pipe(
    [...Rec.toEntries(shared), ...Rec.toEntries(zizmor)],
    Arr.map(([name, value]) =>
      encodeJson(value).pipe(
        Effect.flatMap((json) => fileSystem.writeFileString(path.join(output, name), `${json}\n`)),
      ),
    ),
    Effect.all,
  );
});
