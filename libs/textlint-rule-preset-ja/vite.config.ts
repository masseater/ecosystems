import { DEPENDENCY_SECTION } from "@r_masseater/glossary";
import { library } from "@r_masseater/msch/library";
import { lockedCache } from "@r_masseater/msch/locked-inputs";
import { checkPackage, createPackageFromTarballData } from "@r_masseater/vpa-attw/module";
import { defineConfig } from "vite-plus";

export default defineConfig({
  msch: { oracles: true, publish: { installSize: "48.1 MB" } },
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
        cache: lockedCache(),
      },
      verify: { command: [], dependsOn: ["size"] },
      build: { command: "vp pack", cache: lockedCache() },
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
