import { library } from "@r_masseater/msch/library";
import { lockedCache } from "@r_masseater/msch/locked-inputs";
import { Array as Arr, Option, Result, String as Str, pipe } from "effect";
import { Base64Url } from "effect/encoding";
import { defineConfig } from "vite-plus";
import type { Plugin } from "vite-plus";

/** @hime5 react-ui.vite-config.dom-tests */
const DOM_TESTS = ["src/backdrop-palette.test.ts", "src/skill-tasks.test.ts"];

/** @hime5 react-ui.vite-config.solution-specifier */
const SOLUTION_SPECIFIER = "virtual:skill-task/";

/** @hime5 react-ui.vite-config.solution-directory */
const SOLUTION_DIRECTORY = "/src/skill-task/";

/** @hime5 react-ui.vite-config.solution-file */
const SOLUTION_FILE = 1;

const solutionId = (id: string): Option.Option<string> =>
  pipe(
    Option.liftPredicate(id, Str.startsWith(SOLUTION_SPECIFIER)),
    Option.map(Str.slice(SOLUTION_SPECIFIER.length)),
    Option.map((file) => `${import.meta.dirname}${SOLUTION_DIRECTORY}${file}`),
  );

const solutionSource = (id: string): Option.Option<string> =>
  pipe(
    Str.split(id, SOLUTION_DIRECTORY),
    Arr.get(SOLUTION_FILE),
    Option.flatMap((file) => Arr.head(Str.split(file, "."))),
    Option.flatMap((encoded) => Result.getSuccess(Base64Url.decodeString(encoded))),
  );

const solutionModules = (): Plugin => ({
  name: "skill-task-solutions",
  resolveId: (id) => Option.getOrNull(solutionId(id)),
  load: (id) => Option.getOrNull(solutionSource(id)),
});

export default defineConfig({
  plugins: [solutionModules()],
  msch: { publish: { installSize: "0 B" } },
  run: {
    tasks: {
      test: { command: "vp test run", cache: lockedCache() },
      build: { command: "vp pack", cache: lockedCache() },
      verify: { command: [], dependsOn: ["build"] },
    },
  },
  pack: await library({
    directory: import.meta.dirname,
    platform: "browser",
    groups: [{ subpaths: ["./browser-test/vite"], platform: "node" }],
  }),
  test: {
    projects: [
      {
        extends: true,
        test: { name: "node", include: ["src/**/*.test.ts"], exclude: DOM_TESTS },
      },
      {
        extends: true,
        test: {
          name: "dom",
          include: DOM_TESTS,
          environment: "happy-dom",
          css: { include: [/\.css(?:\?|$)/u] },
        },
      },
    ],
  },
});
