import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Effect, FileSystem } from "effect";
import { resolveConfigFromFile } from "vite-plus";

declare global {
  var masseaterResolvedViteConfigs:
    | Map<string, ReturnType<typeof resolveConfigFromFile>>
    | undefined;
}

/**
 * Resolved Vite configs shared across every copy of this module in a process, so each config
 * resolves once.
 */
const sharedResolutions = (): Map<string, ReturnType<typeof resolveConfigFromFile>> => {
  globalThis.masseaterResolvedViteConfigs ??= new Map<
    string,
    ReturnType<typeof resolveConfigFromFile>
  >();
  return globalThis.masseaterResolvedViteConfigs;
};

/** Resolves a Vite config once for its current text. */
const resolution = Effect.fn("resolution")(function* resolution(file: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const text = yield* fileSystem.readFileString(file);
  return yield* Effect.promise(() =>
    sharedResolutions().getOrInsertComputed(`${file}\0${text}`, () => resolveConfigFromFile(file)),
  );
});

/** Resolves a Vite config with its shared settings, reusing earlier resolutions. */
export const resolvedViteConfig = (file: string): ReturnType<typeof resolveConfigFromFile> =>
  Effect.runPromise(resolution(file).pipe(Effect.provide(nodeServices)));
