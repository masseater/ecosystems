import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { DEPENDENCY_SECTION } from "@r_masseater/node-repo/kestrion";
import { checkPackage, createPackageFromTarballData } from "@r_masseater/vite-plus-adopt/attw";
import { defineConfig } from "vite-plus";

export default defineConfig({
  msch: { publish: { installSize: "48.1 MB" } },
  run: {
    tasks: {
      test: {
        command: "vp test run",
        dependsOn: [
          { task: "build", from: DEPENDENCY_SECTION.devDependencies },
          {
            task: "native",
            from: [DEPENDENCY_SECTION.dependencies, DEPENDENCY_SECTION.devDependencies],
          },
        ],
        cache: LOCKED,
      },
      verify: { command: [], dependsOn: ["size"] },
      build: { command: "vp pack", cache: LOCKED },
      size: { command: "size-limit", dependsOn: ["build"] },
    },
  },
  pack: await library({
    directory: import.meta.dirname,
    dts: true,
    attw: {
      module: { checkPackage, createPackageFromTarballData },
      profile: "esm-only",
      level: "error",
    },
  }),
});
