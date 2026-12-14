import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { describe, expect, layer } from "@effect/vitest";
import { tauriAppConfig, tauriAppTasks, tauriReleaseTasks } from "@r_masseater/desktop-shell/vite";
import { mustSucceed } from "@r_masseater/node-repo/process";
import {
  Array as Arr,
  Effect,
  Exit,
  FileSystem,
  Option,
  Order,
  Path,
  Record as Rec,
  Schema,
  String as Str,
  pipe,
} from "effect";
import { defineConfig } from "vite-plus";
import type { UserConfig } from "vite-plus";

import { platformOf } from "./feed.ts";
import {
  CORRECT_RELEASE,
  LATEST_RELEASE,
  SCOPED_RELEASE,
  UNSIGNED_RELEASE,
} from "./publish-desktop-updates.test.fixture.ts";

/** @hime5 desktop-shell.test.publish-desktop-updates.repository */
const REPOSITORY = "octo/sketchbook";

/** @hime5 desktop-shell.test.publish-desktop-updates.release-tasks */
const RELEASE_TASKS = ["release:windows", "release:publish", "updater-key"];

/** @hime5 desktop-shell.test.publish-desktop-updates.collect-separator */
const THEN = " && ";

/** @hime5 desktop-shell.test.publish-desktop-updates.manifest-schema */
const ManifestSchema = Schema.Struct({ name: Schema.String, version: Schema.String });

/** @hime5 desktop-shell.test.publish-desktop-updates.updater-schema */
const UpdaterSchema = Schema.Struct({ endpoints: Schema.Array(Schema.String) });

/** @hime5 desktop-shell.test.publish-desktop-updates.bundle-schema */
const BundleSchema = Schema.Struct({ createUpdaterArtifacts: Schema.optional(Schema.Boolean) });

/** @hime5 desktop-shell.test.publish-desktop-updates.solution-schema */
const SolutionSchema = Schema.Struct({
  manifest: ManifestSchema,
  tauriConf: Schema.Struct({ plugins: Schema.Struct({ updater: UpdaterSchema }) }),
  releaseConf: Schema.Struct({ bundle: BundleSchema }),
});

/** @hime5 desktop-shell.test.publish-desktop-updates.manifest-json */
const ManifestJson = Schema.fromJsonString(ManifestSchema);

/** @hime5 desktop-shell.test.publish-desktop-updates.task */
const TaskSchema = Schema.Struct({ command: Schema.String });

type Manifest = typeof ManifestSchema.Type;

/** @hime5 desktop-shell.test.publish-desktop-updates.release-vite */
const RELEASE_VITE: UserConfig = defineConfig({
  ...tauriAppConfig({ devPort: 1420, viewport: Option.none() }),
  run: { tasks: { ...tauriAppTasks(), ...tauriReleaseTasks() } },
});

const commandOf = (task: string): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(RELEASE_VITE.run),
    Option.flatMap((run) => Option.fromNullishOr(run.tasks)),
    Option.flatMap((tasks) => Rec.get(tasks, task)),
    Option.flatMap(Schema.decodeUnknownOption(TaskSchema)),
    Option.map(({ command }) => command),
  );

const collectCommand = (): string =>
  pipe(
    commandOf("release:windows"),
    Option.flatMap((command) => Arr.last(Str.split(command, THEN))),
    Option.getOrElse(() => ""),
  );

const fakeBuild = Effect.fn("fakeBuild")(function* fakeBuild(
  root: string,
  installer: string,
  signed: boolean,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const bundle = path.join(root, "target", "release", "bundle", "nsis");
  yield* fileSystem.makeDirectory(bundle, { recursive: true });
  yield* fileSystem.writeFileString(path.join(bundle, installer), "installer");
  if (signed) {
    yield* fileSystem.writeFileString(path.join(bundle, `${installer}.sig`), "signature");
  }
});

const appIn = Effect.fn("appIn")(function* appIn(root: string, manifest: Manifest) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const app = path.join(root, "apps", "sketchbook");
  yield* fileSystem.makeDirectory(app, { recursive: true });
  const text = yield* Schema.encodeEffect(ManifestJson)(manifest);
  yield* fileSystem.writeFileString(path.join(app, "package.json"), text);
  return app;
});

const collected = Effect.fn("collected")(function* collected(
  manifest: Manifest,
  installer: string,
  signed: boolean,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  yield* mustSucceed({ command: "git", args: ["init", "--quiet", root] });
  yield* fakeBuild(root, installer, signed);
  const app = yield* appIn(root, manifest);
  const [command, ...args] = Str.split(collectCommand(), " ");
  yield* mustSucceed({ command, args, cwd: app });
  const assets = yield* fileSystem.readDirectory(path.join(app, "release-assets", "nsis"));
  return Arr.sort(assets, Order.String);
});

const grade = Effect.fn("grade")(function* grade(solution: unknown) {
  const { manifest, tauriConf, releaseConf } =
    yield* Schema.decodeUnknownEffect(SolutionSchema)(solution);
  const installer = `Sketchbook_${manifest.version}_x64-setup.exe`;

  expect(
    pipe(
      RELEASE_TASKS,
      Arr.filter((task) => Option.isNone(commandOf(task))),
    ),
  ).toStrictEqual([]);
  expect(tauriConf.plugins.updater.endpoints).toContain(
    `https://github.com/${REPOSITORY}/releases/download/${manifest.name}-updater/latest.json`,
  );

  const assets = yield* collected(
    manifest,
    installer,
    releaseConf.bundle.createUpdaterArtifacts === true,
  ).pipe(Effect.scoped);

  expect(assets).toStrictEqual([
    `${manifest.name}_${manifest.version}_x64-setup.exe`,
    `${manifest.name}_${manifest.version}_x64-setup.exe.sig`,
  ]);
  expect(pipe(assets, Arr.map(platformOf), Arr.getSomes)).toStrictEqual(["windows-x86_64"]);
});

const rejected = Effect.fn("rejected")(function* rejected(solution: unknown) {
  const outcome = yield* grade(solution).pipe(Effect.exit);

  expect(Exit.isFailure(outcome)).toBe(true);
});

describe("skill task: publish-desktop-updates", () => {
  layer(nodeServices)("solutions", (withFiles) => {
    withFiles.effect("accepts the release set up as the skill says", () => grade(CORRECT_RELEASE));

    withFiles.effect("rejects a scoped package name", () => rejected(SCOPED_RELEASE));

    withFiles.effect("rejects an updater endpoint on the latest release", () =>
      rejected(LATEST_RELEASE),
    );

    withFiles.effect("rejects a release build without updater signatures", () =>
      rejected(UNSIGNED_RELEASE),
    );
  });
});
