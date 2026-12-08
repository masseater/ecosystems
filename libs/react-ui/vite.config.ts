import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

/**
 * Test file that needs a browser-like DOM, so it runs in the happy-dom project and is left out of
 * the Node project.
 * @hime5 react-ui.vite-config.dom-tests
 */
const DOM_TESTS = "src/backdrop-palette.test.ts";

export default defineConfig({
  msch: { publish: { installSize: "0 B" } },
  run: {
    tasks: {
      test: { command: "vp test run", cache: LOCKED },
      build: { command: "vp pack", cache: LOCKED },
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
        test: { name: "node", include: ["src/**/*.test.ts"], exclude: [DOM_TESTS] },
      },
      { extends: true, test: { name: "dom", include: [DOM_TESTS], environment: "happy-dom" } },
    ],
  },
});
