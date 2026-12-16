import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Array as Arr, Effect, FileSystem, Record as Rec } from "effect";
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

/** @hime5 node-repo.resolved-vite-config.task-graph */
export type TaskGraph = Readonly<{
  tasks: Readonly<Record<string, Readonly<{ package: string; name: string }>>>;
}>;

export const hasTask =
  (graph: TaskGraph) =>
  (directory: string, name: string): boolean =>
    Arr.some(Rec.values(graph.tasks), (task) => task.package === directory && task.name === name);
