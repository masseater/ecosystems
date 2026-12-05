import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Effect, FileSystem } from "effect";
import { resolveConfigFromFile } from "vite-plus";

declare global {
  var masseaterResolvedViteConfigs:
    | Map<string, ReturnType<typeof resolveConfigFromFile>>
    | undefined;
}

const sharedResolutions = (): Map<string, ReturnType<typeof resolveConfigFromFile>> => {
  globalThis.masseaterResolvedViteConfigs ??= new Map<
    string,
    ReturnType<typeof resolveConfigFromFile>
  >();
  return globalThis.masseaterResolvedViteConfigs;
};

const resolution = Effect.fn("resolution")(function* resolution(file: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const text = yield* fileSystem.readFileString(file);
  return yield* Effect.promise(() =>
    sharedResolutions().getOrInsertComputed(`${file}\0${text}`, () => resolveConfigFromFile(file)),
  );
});

export const resolvedViteConfig = (file: string): ReturnType<typeof resolveConfigFromFile> =>
  Effect.runPromise(resolution(file).pipe(Effect.provide(nodeServices)));
