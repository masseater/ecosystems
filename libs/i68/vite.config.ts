import { otlp } from "@r_masseater/masseater-utils/vitest-otlp";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      test: { command: "vp test run", cache: LOCKED },
      build: { command: "vp pack", cache: LOCKED },
      verify: { command: [], dependsOn: ["test", "build"] },
      "build-style-tables": { command: "node bin/build-style-tables.ts", cache: false },
      "build-genre-tables": { command: "node bin/build-genre-tables.ts", cache: false },
      "find-habits": { command: "node bin/find-habits.ts", cache: false },
    },
  },
  pack: {
    entry: {
      index: "src/app/index.ts",
      cli: "bin/i68.ts",
      vite: "src/app/vite.ts",
      presets: "src/app/presets.ts",
      habits: "src/app/habits.ts",
    },
    platform: "node",
    sourcemap: true,
    deps: { alwaysBundle: ["@masseater.dev/lint-host"] },
    dts: { generator: "tsgo" },
    publint: { strict: true },
  },
  plugins: [otlp()],
  test: {
    include: ["src/**/*.test.ts"],
  },
});
