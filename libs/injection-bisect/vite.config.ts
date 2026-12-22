import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { lapse, withOtelEnv } from "@r_masseater/workers-otel/lapse";
import { defineConfig } from "vite-plus";

export default defineConfig(
  withOtelEnv({
    msch: {
      publish: { installSize: "205 MB" },
      lint: {
        overrides: [
          {
            files: ["src/**/*.ts"],
            rules: {
              "import/no-namespace": ["error", { ignore: ["linguist-languages", "unpdf"] }],
            },
          },
        ],
      },
    },
    run: {
      tasks: {
        test: { command: "vp test run", cache: LOCKED },
        build: { command: "vp pack", cache: LOCKED },
      },
    },
    pack: [
      {
        entry: ["src/index.ts"],
        platform: "neutral",
        unbundle: true,
        sourcemap: true,
        publint: { strict: true },
        dts: {
          generator: "tsrs",
        },
      },
      {
        entry: { main: "bin/injection-bisect.ts" },
        platform: "node",
        sourcemap: true,
      },
    ],
    plugins: [lapse()],
    test: {
      include: ["src/**/*.test.ts"],
    },
  }),
);
