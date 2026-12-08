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

const taggedError = Schema.TaggedError;

/** @hime5 veltrion.check-release.cli-name Name given to the wrapped test client when checking a release executable. */
const CLI = "check-cli";

/** @hime5 veltrion.check-release.server-url Placeholder MCP server address baked into the wrapped test client. */
const URL = "https://mcp.example.com/mcp";

/** @hime5 veltrion.check-release.server-host Host of the placeholder server, which the help output must not leak. */
const HOST = "mcp.example.com";

/** @hime5 veltrion.check-release.client-id-variable Environment variable the wrapped client reads its Access client id from, which must be reported as missing. */
const VARIABLE = "CHECK_CLIENT_ID";

/** @hime5 veltrion.check-release.success-code Exit code of a process that finished without error. */
const SUCCESS = 0;

/** @hime5 veltrion.check-release.missing-env-code Exit code the wrapped client must return when its required variable is unset. */
const MISSING_ENV = 2;

/** @hime5 veltrion.check-release.executable-mode File permissions that let the downloaded release asset run. */
const EXECUTABLE_MODE = 0o755;

/** @hime5 veltrion.check-release.codesign Path of the macOS tool that verifies the code signature of the wrapped client. */
const CODESIGN = "/usr/bin/codesign";

class ReleaseCheckFailed extends taggedError<
  ReleaseCheckFailed,
  { readonly brand: unique symbol }
>()("ReleaseCheckFailed", { message: Schema.String }) {}

interface Ran {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

type Spawned<Value> = Effect.Effect<
  Value,
  PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner
>;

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

const unsigned = (wrapped: string): Spawned<readonly string[]> =>
  run(CODESIGN, ["--verify", "--strict", wrapped]).pipe(
    Effect.map(({ code, stderr }) =>
      Arr.filter([`codesign --verify failed: ${stderr}`], () => code !== SUCCESS),
    ),
  );

const signingProblems = (wrapped: string): Spawned<readonly string[]> =>
  unsigned(wrapped).pipe(
    Effect.when(Effect.sync(() => process.platform === "darwin")),
    Effect.map((problems) => Arr.flatten(Arr.getSomes([problems]))),
  );

/** @hime5 veltrion.check-release.host-target Release target of the current machine, failing the check when veltrion builds none for it. */
const hostTarget = Effect.fromOption(targetOf(process.platform, process.arch)).pipe(
  Effect.mapError(() =>
    ReleaseCheckFailed.make({
      message: `no veltrion target for ${process.platform}-${process.arch}`,
    }),
  ),
);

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

export const runCheckRelease = (packageDir: string): void => {
  checkRelease(packageDir).pipe(runMain("veltrion-check-release"));
};
