import { otlp } from "@r_masseater/masseater-utils/vitest-otlp";
import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

import { fumx } from "./src/vite.ts";

export default defineConfig({
  msch: {
    fallow: { ignoreDependencies: ["langium-cli"] },
  },
  plugins: [fumx(), otlp()],
  run: {
    tasks: {
      grammar: "langium generate",
      "grammar:check": "langium generate && git diff --exit-code -- generated",
      typecheck: "tsrs --runExternalCode",
      test: { command: "vp test run", cache: LOCKED },
      build: { command: "vp pack", cache: LOCKED },
      verify: { command: [], dependsOn: ["grammar:check", "typecheck", "build"] },
      "build-style-tables": { command: "node bin/build-style-tables.ts", cache: false },
      "build-genre-tables": { command: "node bin/build-genre-tables.ts", cache: false },
      "find-habits": { command: "node bin/find-habits.ts", cache: false },
    },
  },
  pack: await library({
    directory: import.meta.dirname,
    tsconfig: "tsconfig.build.json",
    dts: true,
    groups: [{ subpaths: ["./mapper", "fumx"], dts: false }],
  }),
  test: {
    include: ["src/**/*.test.ts"],
    isolate: false,
    testTimeout: 60_000,
  },
});
