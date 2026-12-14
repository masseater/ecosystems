import { stripVTControlCharacters } from "node:util";

import { Effect, Stream } from "effect";
import { ChildProcess } from "effect/process";

/** @hime5 msch.plugin-dependencies.installed */
export interface Installed {
  readonly code: number;
  readonly detail: string;
}

/** @internal */
export const installed = Effect.fn("installed")(function* installed(sandbox: string) {
  const handle = yield* ChildProcess.make("bun", ["install", "--frozen-lockfile"], {
    cwd: sandbox,
    extendEnv: true,
    stdin: "ignore",
    stdout: "ignore",
  });
  const detail = yield* handle.stderr.pipe(
    Stream.decodeText(),
    Stream.mkString,
    Effect.map(stripVTControlCharacters),
  );
  const code = yield* handle.exitCode;
  return { code: Number(code), detail } satisfies Installed;
}, Effect.scoped);
