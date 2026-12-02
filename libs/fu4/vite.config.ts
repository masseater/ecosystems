import { otlp } from "@r_masseater/masseater-utils/vitest-otlp";
import { ADDON_TEST, addonTasks } from "@r_masseater/msch/addon-tasks";
import { library } from "@r_masseater/msch/library";
import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      verify: { command: [], dependsOn: ["cargo", "build"] },
      "generate-data": { command: "node bin/generate-data.ts", cache: false },
      ...(await addonTasks({
        directory: import.meta.dirname,
        command: "node bin/build-native.ts",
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
    testTimeout: 60_000,
  },
});
