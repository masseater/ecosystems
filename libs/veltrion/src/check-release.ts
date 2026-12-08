import { runMain } from "@r_masseater/node-repo/node-main";
import type { PlatformError } from "effect";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Path,
  Schema,
  Stream,
  String as Str,
  pipe,
} from "effect";
import { ChildProcess } from "effect/process";
import type { ChildProcessSpawner } from "effect/process";

import { assetOf, executableOf, targetOf } from "./target.ts";

/** Local alias of the Schema tagged error constructor used to declare the release check failure. */
const taggedError = Schema.TaggedError;

/**
 * Name given to the wrapped test client when checking a release executable.
 * @hime5 veltrion.check-release.cli-name
 */
const CLI = "check-cli";

/**
 * Placeholder MCP server address baked into the wrapped test client.
 * @hime5 veltrion.check-release.server-url
 */
const URL = "https://mcp.example.com/mcp";

/**
 * Host of the placeholder server, which the help output must not leak.
 * @hime5 veltrion.check-release.server-host
 */
const HOST = "mcp.example.com";

/**
 * Environment variable the wrapped client reads its Access client id from, which must be reported
 * as missing.
 * @hime5 veltrion.check-release.client-id-variable
 */
const VARIABLE = "CHECK_CLIENT_ID";

/**
 * Exit code of a process that finished without error.
 * @hime5 veltrion.check-release.success-code
 */
const SUCCESS = 0;

/**
 * Exit code the wrapped client must return when its required variable is unset.
 * @hime5 veltrion.check-release.missing-env-code
 */
const MISSING_ENV = 2;

/**
 * File permissions that let the downloaded release asset run.
 * @hime5 veltrion.check-release.executable-mode
 */
const EXECUTABLE_MODE = 0o755;

/**
 * Path of the macOS tool that verifies the code signature of the wrapped client.
 * @hime5 veltrion.check-release.codesign
 */
const CODESIGN = "/usr/bin/codesign";

class ReleaseCheckFailed extends taggedError<
  ReleaseCheckFailed,
  { readonly brand: unique symbol }
>()("ReleaseCheckFailed", { message: Schema.String }) {}

/** Exit code and captured output of a finished child process. */
interface Ran {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** Effect that spawns child processes and may fail with a platform error. */
type Spawned<Value> = Effect.Effect<
  Value,
  PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner
>;

/** Runs an executable without the parent environment and captures its exit code and output. */
const run = (file: string, args: readonly string[]): Spawned<Ran> =>
  Effect.gen(function* ran() {
    const handle = yield* ChildProcess.make(file, args, { extendEnv: false, stdin: "ignore" });
    const [stdout, stderr, code] = yield* Effect.all(
      [
        handle.stdout.pipe(Stream.decodeText(), Stream.mkString),
        handle.stderr.pipe(Stream.decodeText(), Stream.mkString),
        handle.exitCode,
      ],
      { concurrency: "unbounded" },
    );
    return { code: Number(code), stdout, stderr };
  }).pipe(Effect.scoped);

/** Lists the expectations that the help, auth and tools runs of the wrapped client failed. */
const problemsOf = ([help, auth, tools]: readonly [Ran, Ran, Ran]): readonly string[] =>
  pipe(
    [
      [help.code === SUCCESS && Str.includes(`${CLI} tools`)(help.stdout), "--help failed"],
      [
        !Str.includes("veltrion")(help.stdout) && !Str.includes(HOST)(help.stdout),
        "--help shows the wrapper or the URL",
      ],
      [Str.includes(`${VARIABLE} (missing)`)(auth.stdout), "auth does not report the variable"],
      [tools.code === MISSING_ENV, `tools without the variable exited ${String(tools.code)}`],
    ] as const,
    Arr.filter(([passed]) => !passed),
    Arr.map(([, problem]) => problem),
  );

/** Reports a problem when codesign rejects the wrapped client. */
const unsigned = (wrapped: string): Spawned<readonly string[]> =>
  run(CODESIGN, ["--verify", "--strict", wrapped]).pipe(
    Effect.map(({ code, stderr }) =>
      Arr.filter([`codesign --verify failed: ${stderr}`], () => code !== SUCCESS),
    ),
  );

/** Checks the code signature only on macOS, where release executables must be signed. */
const signingProblems = (wrapped: string): Spawned<readonly string[]> =>
  unsigned(wrapped).pipe(
    Effect.when(Effect.sync(() => process.platform === "darwin")),
    Effect.map((problems) => Arr.flatten(Arr.getSomes([problems]))),
  );

/**
 * Release target of the current machine, failing the check when veltrion builds none for it.
 * @hime5 veltrion.check-release.host-target
 */
const hostTarget = Effect.fromOption(targetOf(process.platform, process.arch)).pipe(
  Effect.mapError(() =>
    ReleaseCheckFailed.make({
      message: `no veltrion target for ${process.platform}-${process.arch}`,
    }),
  ),
);

/**
 * Makes the built release asset executable and uses it to wrap a test client in a temporary folder.
 */
const wrapAsset = Effect.fn("veltrion.wrapAsset")(function* wrapAsset(packageDir: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const target = yield* hostTarget;
  const asset = path.join(packageDir, "release-assets", assetOf(target));
  yield* fileSystem.chmod(asset, EXECUTABLE_MODE);
  const directory = yield* fileSystem.makeTempDirectoryScoped({ prefix: "veltrion-" });
  const wrapped = path.join(directory, Str.replace("veltrion", CLI)(executableOf(target)));
  const wrap = yield* run(asset, [
    "wrap",
    "--name",
    CLI,
    "--url",
    URL,
    "--auth-header",
    `CF-Access-Client-Id=${VARIABLE}`,
    "--out",
    wrapped,
  ]);
  yield* ReleaseCheckFailed.make({ message: `wrap failed: ${wrap.stderr}` }).pipe(
    Effect.fail,
    Effect.when(Effect.sync(() => wrap.code !== SUCCESS)),
  );
  return wrapped;
});

/**
 * Wraps a test client with the release asset and fails with every problem found running and
 * verifying it.
 */
const checkRelease = Effect.fn("veltrion.checkRelease")(function* checkRelease(packageDir: string) {
  const wrapped = yield* wrapAsset(packageDir);
  const ran = yield* Effect.all(
    [run(wrapped, ["--help"]), run(wrapped, ["auth"]), run(wrapped, ["tools"])],
    { concurrency: 1 },
  );
  const problems = [...problemsOf(ran), ...(yield* signingProblems(wrapped))];
  yield* ReleaseCheckFailed.make({ message: Arr.join(problems, "; ") }).pipe(
    Effect.fail,
    Effect.when(Effect.sync(() => Arr.isReadonlyArrayNonEmpty(problems))),
  );
}, Effect.scoped);

/** Entry point that checks a release asset of a package directory as a Node.js program. */
export const runCheckRelease = (packageDir: string): void => {
  checkRelease(packageDir).pipe(runMain("veltrion-check-release"));
};
