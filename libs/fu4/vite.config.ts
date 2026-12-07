import { otlp } from "@r_masseater/masseater-utils/vitest-otlp";
import { ADDON_TEST, addonTasks } from "@r_masseater/msch/addon-tasks";
import { library } from "@r_masseater/msch/library";
import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      verify: { command: [], dependsOn: ["build"] },
      "generate-data": { command: "node bin/generate-data.ts", cache: false },
      ...(await addonTasks({
        directory: import.meta.dirname,
        command: "build-addon",
        crate: "fu4",
        release: true,
      })),
      test: ADDON_TEST,
    },
  },
  pack: await library({ directory: import.meta.dirname }),
  plugins: [otlp()],
  test: {
    include: ["src/**/*.test.ts"],
    isolate: false,
    testTimeout: 60_000,
  },
});
