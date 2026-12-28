import { lockedCache } from "@r_masseater/msch/locked-inputs";
import { lapse, withOtelEnv } from "@r_masseater/workers-otel/lapse";
import { defineConfig } from "vite-plus";

export default defineConfig(
  withOtelEnv({
    msch: {
      publish: { installSize: "205 MB" },
      devDependencies: {
        "lapse が Vitest のスパンを送るとき、OpenTelemetry の SDK を読み込む": {
          use: ["instrumentation"],
        },
      },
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
        test: { command: "vp test run", cache: lockedCache() },
        build: { command: "vp pack", cache: lockedCache() },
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
