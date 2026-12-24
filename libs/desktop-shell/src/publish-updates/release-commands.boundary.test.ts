import { fileURLToPath } from "node:url";

import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { describe, expect, layer } from "@effect/vitest";
import { run } from "@r_masseater/node-repo/process";
import {
  Array as Arr,
  Config,
  Effect,
  Exit,
  FileSystem,
  Order,
  Path,
  Schema,
  String as Str,
  pipe,
} from "effect";

import { environmentOf } from "./manifest.ts";

/** @hime5 desktop-shell.test.release-commands.cli */
const CLI = fileURLToPath(import.meta.resolve("@r_masseater/desktop-shell/release-cli"));

/** @hime5 desktop-shell.test.release-commands.version */
const VERSION = "0.10.0";

/** @hime5 desktop-shell.test.release-commands.executable */
const EXECUTABLE = 0o755;

/** @hime5 desktop-shell.test.release-commands.answers */
type Answers = Readonly<Record<string, string>>;

/** @hime5 desktop-shell.test.release-commands.fake-gh */
const FAKE_GH = `#!${process.execPath}
import { appendFileSync, copyFileSync, readFileSync } from "node:fs";
const { answers } = JSON.parse(readFileSync(process.env.GH_FAKE + "/answers.json", "utf8"));
const asked = process.argv.slice(2).join(" ");
appendFileSync(process.env.GH_FAKE + "/asked.txt", asked + "\\n");
const upload = process.argv[3] === "upload" ? process.argv[5] : "";
if (upload) copyFileSync(upload, process.env.GH_FAKE + "/latest.json");
const key = Object.keys(answers).find((start) => asked.startsWith(start));
if (key === undefined) { console.error("gh: Not Found (HTTP 404)"); process.exit(1); }
console.log(answers[key]);
`;

/** @hime5 desktop-shell.test.release-commands.answers-json */
const AnswersJson = Schema.fromJsonString(
  Schema.Struct({ answers: Schema.Record(Schema.String, Schema.String) }),
);

const written = Effect.fn(function* written(file: string, text: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fileSystem.makeDirectory(path.dirname(file), { recursive: true });
  yield* fileSystem.writeFileString(file, text);
});

const inApp = Effect.fn(function* inApp(files: readonly string[]) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  const app = path.join(root, "apps", "sketchbook");
  yield* run("git", ["init", "--quiet", root]);
  yield* written(
    path.join(app, "package.json"),
    `{ "name": "sketchbook", "version": "${VERSION}", "type": "module" }`,
  );
  yield* Effect.forEach(files, (file) => written(path.join(root, file), file), { concurrency: 1 });
  return { app, root };
});

const collected = Effect.fn(function* collected(kind: string, files: readonly string[]) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { app } = yield* inApp(
    pipe(
      files,
      Arr.map((file) => `target/release/bundle/${kind}/${file}`),
    ),
  );
  yield* run(process.execPath, [CLI, "bundle-collect", kind], { cwd: app });
  const assets = yield* fileSystem.readDirectory(path.join(app, "release-assets", kind));
  return Arr.sort(assets, Order.String);
}, Effect.scoped);

const fakeGh = Effect.fn(function* fakeGh(root: string, answers: Answers) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = yield* Schema.encodeEffect(AnswersJson)({ answers });
  yield* written(path.join(root, "answers.json"), text);
  const gh = path.join(root, "bin", "gh");
  yield* written(gh, FAKE_GH);
  yield* fileSystem.chmod(gh, EXECUTABLE);
  yield* written(
    path.join(root, "bin", "package.json"),
    '{ "name": "fake-gh", "private": true, "type": "module" }',
  );
});

const withGh = Effect.fn(function* withGh(
  command: string,
  answers: Answers,
  files: readonly string[] = [],
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { app, root } = yield* inApp(files);
  yield* fakeGh(root, answers);
  const programs = yield* Config.String("PATH");
  yield* run(process.execPath, [CLI, command], {
    cwd: app,
    env: {
      GH_FAKE: root,
      GITHUB_REPOSITORY: "octo/sketchbook",
      GITHUB_SHA: "abc",
      GITHUB_STEP_SUMMARY: path.join(root, "summary.md"),
      PATH: `${path.join(root, "bin")}:${programs}`,
      RELEASE_TAG: `sketchbook-v${VERSION}`,
    },
  });
  const asked = yield* fileSystem.readFileString(path.join(root, "asked.txt"));
  return Str.split("\n")(Str.trim(asked));
}, Effect.scoped);

const feedOf = (version: string): string =>
  `{"version":"${version}","notes":"","pub_date":"2026-01-01T00:00:00.000Z","platforms":{}}`;

/** @hime5 desktop-shell.test.release-commands.signed-assets */
const SIGNED = [
  "apps/sketchbook/release-assets/nsis/sketchbook_0.10.0_x64-setup.exe",
  "apps/sketchbook/release-assets/nsis/sketchbook_0.10.0_x64-setup.exe.sig",
];

const uploads = Effect.fn(function* uploads(offered: string) {
  const asked = yield* withGh(
    "updater-feed",
    { "release download": feedOf(offered), "release view": "", "release upload": "" },
    SIGNED,
  );
  return pipe(asked, Arr.some(Str.startsWith("release upload")));
});

describe("bundle-collect", () => {
  layer(nodeServices)("in an app", (withFiles) => {
    withFiles.effect("collects only the bundles of the version being released", () =>
      Effect.gen(function* collecting() {
        const assets = yield* collected("nsis", [
          "Sketch_Book_0.9.0_x64-setup.exe",
          "Sketch_Book_0.9.0_x64-setup.exe.sig",
          "Sketch_Book_0.10.0_x64-setup.exe",
          "Sketch_Book_0.10.0_x64-setup.exe.sig",
        ]);

        expect(assets).toStrictEqual([
          "sketchbook_0.10.0_x64-setup.exe",
          "sketchbook_0.10.0_x64-setup.exe.sig",
        ]);
      }),
    );

    withFiles.effect("keeps the version in the name of an rpm", () =>
      Effect.gen(function* collecting() {
        const assets = yield* collected("rpm", ["Sketchbook-0.10.0-1.x86_64.rpm"]);

        expect(assets).toStrictEqual(["sketchbook-0.10.0-1.x86_64.rpm"]);
      }),
    );

    withFiles.effect("refuses a build of another version than package.json", () =>
      Effect.gen(function* refusing() {
        const outcome = yield* collected("nsis", ["Sketchbook_0.9.0_x64-setup.exe"]).pipe(
          Effect.exit,
        );

        expect(Exit.isFailure(outcome)).toBe(true);
      }),
    );
  });
});

describe("updater commands", () => {
  layer(nodeServices)("in an app", (withFiles) => {
    withFiles.effect("move the feed forward and never back to an older version", () =>
      Effect.gen(function* feeding() {
        const forward = yield* uploads("0.9.0");
        const back = yield* uploads("0.11.0");

        expect({ forward, back }).toStrictEqual({ forward: true, back: false });
      }),
    );

    withFiles.effect("leave an existing environment and its key alone", () =>
      Effect.gen(function* keying() {
        const environment = `api repos/octo/sketchbook/environments/${environmentOf("sketchbook")}`;
        const asked = yield* withGh("updater-key", {
          [environment]: "{}",
          "api --paginate": "OTHER\nTAURI_SIGNING_PRIVATE_KEY",
        });

        expect(asked).toStrictEqual([
          environment,
          `api --paginate repos/octo/sketchbook/environments/${environmentOf("sketchbook")}/secrets --jq .secrets[].name`,
        ]);
      }),
    );
  });
});
