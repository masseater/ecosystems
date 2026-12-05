import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Effect, FileSystem } from "effect";
import { resolveConfigFromFile } from "vite-plus";

export type ResolvedViteConfig = Awaited<ReturnType<typeof resolveConfigFromFile>>;

declare global {
  var masseaterResolvedViteConfigs: Map<string, Promise<ResolvedViteConfig>> | undefined;
}

const sharedResolutions = (): Map<string, Promise<ResolvedViteConfig>> => {
  globalThis.masseaterResolvedViteConfigs ??= new Map<string, Promise<ResolvedViteConfig>>();
  return globalThis.masseaterResolvedViteConfigs;
};

const resolution = Effect.fn("resolution")(function* resolution(file: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const text = yield* fileSystem.readFileString(file);
  return yield* Effect.promise(() =>
    sharedResolutions().getOrInsertComputed(`${file}\0${text}`, () => resolveConfigFromFile(file)),
  );
});

export const resolvedViteConfig = (file: string): Promise<ResolvedViteConfig> =>
  Effect.runPromise(resolution(file).pipe(Effect.provide(nodeServices)));
