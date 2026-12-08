import { NodeFileSystem } from "@effect/platform-node-shared";
import { mappedOutput } from "@r_masseater/node-repo/mapped-import/mapper";
import type { Request } from "@r_masseater/node-repo/mapped-import/mapper";
import { Effect, FileSystem, ManagedRuntime } from "effect";
import type { TransformResult } from "ts-content-mapper";

import { songModuleOf } from "#/build-song-module/index.ts";

const transformSong = Effect.fn("transformSong")(function* transformSong(request: Request) {
  const fileSystem = yield* FileSystem.FileSystem;
  const { mapped } = yield* songModuleOf({
    path: request.fileName,
    content: request.content,
    read: (path) => fileSystem.readFileString(path),
  });
  return mappedOutput({ request, mapped });
});

/** @hime5 fumx.transform.runtime Long-lived runtime with the Node file system that serves every transform request. */
const runtime = ManagedRuntime.make(NodeFileSystem.layer);

export const transform = (request: Request): Promise<TransformResult> =>
  runtime.runPromise(transformSong(request));
