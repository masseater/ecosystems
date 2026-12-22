import type { defineTool, installAll, mergeOutcomes } from "@r_masseater/vpa";
import { checkRepository } from "@r_masseater/y8";
import { Effect, FileSystem, Path, Record as Rec } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

type Y8Settings = Parameters<typeof checkRepository>[0]["settings"];

type Finding = ReturnType<typeof mergeOutcomes>["findings"][number];

type ToolError = Effect.Error<typeof installAll>;

type ToolServices = Effect.Services<
  ReturnType<NonNullable<Parameters<typeof defineTool>[0]["check"]>>
>;

/** @stability experimental */
export const lintRoot = (
  root: string,
  settings: Y8Settings,
): Effect.Effect<
  readonly Finding[],
  ToolError,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner | ToolServices
> =>
  Effect.gen(function* lintIn() {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    yield* spawner.exitCode(ChildProcess.make("git", ["init", "-q"], { cwd: root }));
    const outcome = yield* checkRepository({
      key: "y8",
      root,
      configFiles: [],
      settings,
      arguments: [],
    });
    return outcome.findings;
  });

/** @stability experimental */
export const lintFiles = (
  files: Readonly<Record<string, string>>,
  settings: Y8Settings,
): Effect.Effect<
  readonly Finding[],
  ToolError,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner | ToolServices
> =>
  Effect.gen(function* fixture() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* fileSystem.makeTempDirectoryScoped();
    for (const [name, text] of Rec.toEntries(files)) {
      yield* fileSystem.makeDirectory(path.dirname(path.join(root, name)), { recursive: true });
      yield* fileSystem.writeFileString(path.join(root, name), text);
    }
    return yield* lintRoot(root, settings);
  }).pipe(Effect.scoped);
