import { layer as fixtureLayer } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { strictEqual } from "@effect/vitest/utils";
import { Effect, FileSystem, Path } from "effect";

import { directoryWith } from "#/shared/lib/fixture.test.support.ts";

import { writeGitHooks } from "./git-hooks.ts";

const NONE = 0;
const ALL = 3;
const LFS = "*.png filter=lfs diff=lfs merge=lfs -text\n";

const readHook = (
  root: string,
  name: string,
): Effect.Effect<string, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* read() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    return yield* fs.readFileString(path.join(root, ".vite-hooks", name)).pipe(Effect.orDie);
  });

const writesEveryHookOnce = Effect.gen(function* writesOnce() {
  const root = yield* directoryWith({ ".vite-hooks/pre-push": "vp run verify\n" });
  strictEqual(yield* writeGitHooks(root).pipe(Effect.orDie), ALL);
  strictEqual(yield* writeGitHooks(root).pipe(Effect.orDie), NONE);
  strictEqual(yield* readHook(root, "post-checkout"), '[ "$3" = 0 ] || vp install\n');
  strictEqual(yield* readHook(root, "post-merge"), "vp install\n");
  strictEqual(yield* readHook(root, "post-rewrite"), "vp install\n");
});

const keepsLfsHooks = Effect.gen(function* keepsLfs() {
  const root = yield* directoryWith({ ".gitattributes": LFS, ".vite-hooks/pre-push": "x\n" });
  yield* writeGitHooks(root).pipe(Effect.orDie);
  strictEqual(
    yield* readHook(root, "post-checkout"),
    'git lfs post-checkout "$@"\n[ "$3" = 0 ] || vp install\n',
  );
  strictEqual(yield* readHook(root, "post-merge"), 'git lfs post-merge "$@"\nvp install\n');
  strictEqual(yield* readHook(root, "post-rewrite"), "vp install\n");
});

const skipsWithoutHooks = Effect.gen(function* skips() {
  const root = yield* directoryWith({ "package.json": "{}\n" });
  strictEqual(yield* writeGitHooks(root).pipe(Effect.orDie), NONE);
});

layer(fixtureLayer)("writing git hooks", (it) => {
  it.effect("writes the install hooks and leaves them alone when current", () =>
    Effect.scoped(writesEveryHookOnce),
  );
  it.effect("runs git lfs first when the repository uses LFS", () => Effect.scoped(keepsLfsHooks));
  it.effect("writes nothing when the repository has no .vite-hooks", () =>
    Effect.scoped(skipsWithoutHooks),
  );
});
