import { runMain } from "@r_masseater/node-repo/node-main";
import {
  Array as Arr,
  Console,
  Effect,
  FileSystem,
  Option,
  Path,
  Runtime,
  Schema,
  Stdio,
} from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { SUPPORTED, executableOf, targetOf } from "./target.ts";

const taggedError = Schema.TaggedError;

/** @hime5 veltrion.launcher.success-code Exit code of a native run that finished without error. */
const SUCCESS = 0;

class Exited extends taggedError<Exited, { readonly brand: unique symbol }>()("Exited", {
  code: Schema.Int,
}) {
  public override readonly [Runtime.errorReported] = false;
  public override get [Runtime.errorExitCode](): number {
    return this.code;
  }
}

/** @hime5 veltrion.launcher.no-executable-code Exit code the launcher returns when no executable exists for the machine. */
const NO_EXECUTABLE = 1;

/** @hime5 veltrion.launcher.exited-without-executable Exit failure raised when the launcher cannot find an executable to run. */
const exitedWithoutExecutable = Exited.make({ code: NO_EXECUTABLE });

const noExecutable = (message: string): Effect.Effect<never, Exited> =>
  Console.error(message).pipe(Effect.andThen(Effect.fail(exitedWithoutExecutable)));

const installed = (target: string, file: string): Option.Option<string> =>
  Option.liftThrowable(() => import.meta.resolve(`@r_masseater/veltrion-${target}/${file}`))();

const executableFor = Effect.fn("veltrion.executableFor")(function* executableFor(target: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = executableOf(target);
  const urls = installed(target, file).pipe(Option.toArray);
  const published = yield* Effect.forEach(
    urls,
    (url) => Effect.option(path.fromFileUrl(new URL(url))),
    { concurrency: 1 },
  );
  const candidates = [
    ...Arr.getSomes(published),
    path.join(import.meta.dirname, "..", "native", file),
  ];
  const found = yield* Effect.findFirst(candidates, (candidate) =>
    fileSystem.exists(candidate).pipe(Effect.orElseSucceed(() => false)),
  );
  return yield* Effect.fromOption(found).pipe(
    Effect.catch(() => noExecutable(`veltrion: ${file} is not installed.`)),
  );
});

const launch = Effect.fn("veltrion.launch")(function* launch(platform: string, arch: string) {
  const target = yield* Effect.fromOption(targetOf(platform, arch)).pipe(
    Effect.catch(() =>
      noExecutable(
        `veltrion has no executable for ${platform}-${arch}. Supported: ${Arr.join(SUPPORTED, ", ")}.`,
      ),
    ),
  );
  const executable = yield* executableFor(target);
  const args = yield* (yield* Stdio.Stdio).args;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const exitCode = yield* spawner.exitCode(
    ChildProcess.make(executable, args, {
      extendEnv: true,
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
    }),
  );
  const code = Number(exitCode);
  yield* Exited.make({ code }).pipe(Effect.fail, Effect.when(Effect.sync(() => code !== SUCCESS)));
});

export const runLauncher = (): void => {
  launch(process.platform, process.arch).pipe(runMain("veltrion"));
};
