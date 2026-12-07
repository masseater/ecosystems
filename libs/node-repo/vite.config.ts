import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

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
    groups: [
      {
        subpaths: ["./model-server", "./model-server/process"],
        deps: { alwaysBundle: [/^effect(?:\/|$)/u, /^@effect\//u] },
      },
    ],
  }),
  test: { testTimeout: 60_000, include: ["src/**/*.test.ts"] },
});
