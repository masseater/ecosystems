import { run } from "@r_masseater/node-repo/process";
import { Effect, FileSystem, Path } from "effect";
import { Command } from "effect/cli";

/** @hime5 desktop-shell.desktop-build-blood.package-directory */
const PACKAGE = `${import.meta.dirname}/..`;

/** @hime5 desktop-shell.desktop-build-blood.source-directory */
const SOURCE = `${PACKAGE}/native/blood`;

/** @hime5 desktop-shell.desktop-build-blood.output-directory */
const OUTPUT = `${PACKAGE}/native/desktop-shell/prebuilt`;

/** @hime5 desktop-shell.desktop-build-blood.runtime-prefix */
const RUNTIME_PREFIX = "desktop_shell";

/** @hime5 desktop-shell.desktop-build-blood.executable-mode */
const EXECUTABLE_MODE = 0o755;

/** @hime5 desktop-shell.desktop-build-blood.library */
interface Library {
  readonly target: string;
  readonly emit: string;
  readonly file: string;
}

/** @hime5 desktop-shell.desktop-build-blood.linux */
const LINUX = {
  target: "x86_64-unknown-linux-gnu",
  emit: "staticlib",
  file: "libdesktop_shell_line.a",
} as const satisfies Library;

/** @hime5 desktop-shell.desktop-build-blood.windows */
const WINDOWS = {
  target: "x86_64-pc-windows-msvc",
  emit: "cdylib",
  file: "desktop_shell_line.lib",
} as const satisfies Library;

/** @hime5 desktop-shell.desktop-build-blood.archiving-clang */
const ARCHIVING_CLANG = String.raw`#!/bin/sh
set -eu
case " $* " in
*" -shared "*) ;;
*) exec clang "$@" ;;
esac
previous=""
for argument in "$@"; do
  case "$argument" in
  @*) linked=$(printf %s "$argument" | cut -c 2-) ;;
  /IMPLIB:*) : > "$(printf %s "$argument" | cut -c 9-)" ;;
  esac
  if [ "$previous" = -o ]; then library=$argument; fi
  previous=$argument
done
grep '\.o"*$' "$linked" > "$linked.objects"
exec "$(clang -print-prog-name=lld-link)" /lib "/out:$library" "@$linked.objects"
`;

const compile = Effect.fn(function* compile(library: Library, scratch: string, clang: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { target, emit, file } = library;
  const built = path.join(scratch, file);
  const kind = ["--release", "--target", target, "--emit", emit, "--rt-prefix", RUNTIME_PREFIX];
  yield* run("blood", ["build", ...kind, "-o", built], {
    cwd: SOURCE,
    env: { BLOOD_CC: clang },
    show: true,
  });
  const directory = path.join(OUTPUT, target);
  yield* fileSystem.makeDirectory(directory, { recursive: true });
  yield* fileSystem.copyFile(built, path.join(directory, file));
});

const build = Effect.fn(function* build() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const scratch = yield* fileSystem.makeTempDirectoryScoped();
  const archivingClang = path.join(scratch, "clang");
  yield* fileSystem.writeFileString(archivingClang, ARCHIVING_CLANG, { mode: EXECUTABLE_MODE });
  yield* compile(LINUX, scratch, "clang");
  yield* compile(WINDOWS, scratch, archivingClang);
});

/**
 * @hime5 desktop-shell.desktop-build-blood.command
 * @internal
 */
export const command = Command.make("desktop-shell-blood", {}, () => Effect.scoped(build()));
