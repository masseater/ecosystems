import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

import { fumx } from "./src/app/vite.ts";

export default defineConfig({
  msch: {
    fallow: { ignoreDependencies: ["langium-cli"] },
  },
  plugins: [fumx()],
  run: {
    tasks: {
      grammar: "langium generate",
      "grammar:check": "langium generate && git diff --exit-code -- generated",
      typecheck: "tsrs --runExternalCode",
      test: { command: "vp test run", cache: LOCKED },
      build: { command: "vp pack", cache: LOCKED },
      verify: { command: [], dependsOn: ["grammar:check", "typecheck", "build"] },
    },
  },
  pack: await library({
    directory: import.meta.dirname,
    tsconfig: "tsconfig.build.json",
    dts: true,
    groups: [
      {
        subpaths: [
          "./mapper",
          "als-to-fumx",
          "fumx-language-server",
          "midi-to-fumx",
          "song-report",
        ],
        dts: false,
      },
    ],
  }),
  test: {
    include: ["src/**/*.test.ts"],
    testTimeout: 60_000,
  },
});
