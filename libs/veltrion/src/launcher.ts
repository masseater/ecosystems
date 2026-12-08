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

/** Local alias of the Schema tagged error constructor used to declare the exit error. */
const taggedError = Schema.TaggedError;

/**
 * Exit code of a native run that finished without error.
 * @hime5 veltrion.launcher.success-code
 */
const SUCCESS = 0;

class Exited extends taggedError<Exited, { readonly brand: unique symbol }>()("Exited", {
  code: Schema.Int,
}) {
  public override readonly [Runtime.errorReported] = false;
  public override get [Runtime.errorExitCode](): number {
    return this.code;
  }
}

/**
 * Exit code the launcher returns when no executable exists for the machine.
 * @hime5 veltrion.launcher.no-executable-code
 */
const NO_EXECUTABLE = 1;

/**
 * Exit failure raised when the launcher cannot find an executable to run.
 * @hime5 veltrion.launcher.exited-without-executable
 */
const exitedWithoutExecutable = Exited.make({ code: NO_EXECUTABLE });

/** Prints why no executable can run and exits with the missing-executable code. */
const noExecutable = (message: string): Effect.Effect<never, Exited> =>
  Console.error(message).pipe(Effect.andThen(Effect.fail(exitedWithoutExecutable)));

/** Resolves the executable in the installed platform package, if npm installed one. */
const installed = (target: string, file: string): Option.Option<string> =>
  Option.liftThrowable(() => import.meta.resolve(`@r_masseater/veltrion-${target}/${file}`))();

/**
 * Finds the executable for a target, preferring the published platform package over a local dev
 * build.
 */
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

/**
 * Runs the native executable for the machine with the launcher's arguments and passes on its exit
 * code.
 */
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

/** Entry point that starts the native executable for the current machine. */
export const runLauncher = (): void => {
  launch(process.platform, process.arch).pipe(runMain("veltrion"));
};
