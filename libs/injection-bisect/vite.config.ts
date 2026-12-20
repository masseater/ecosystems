import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { OTEL_ENV, lapse } from "@r_masseater/workers-otel/lapse";
import { defineConfig } from "vite-plus";

export default defineConfig({
  msch: {
    publish: { installSize: "205 MB" },
    lint: {
      overrides: [
        {
          files: ["src/**/*.ts"],
          rules: { "import/no-namespace": ["error", { ignore: ["linguist-languages", "unpdf"] }] },
        },
      ],
    },
  },
  run: {
    tasks: {
      test: { command: "vp test run", cache: { ...LOCKED, untrackedEnv: OTEL_ENV } },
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
});
