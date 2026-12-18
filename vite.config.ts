import { repositoryConfig } from "@r_masseater/msch/config";
import { defineConfig } from "vite-plus";

/** @hime5 ecosystems.vite-config.built */
const built = await repositoryConfig({
  root: import.meta.dirname,
  usage: { endpoint: "https://telemetry.masseater.dev" },
  fallow: {
    production: true,
    usedClassMembers: [
      { implements: "LegacySymbol", members: ["getName", "getDeclarations"] },
      {
        implements: "LegacyType",
        members: [
          "symbol",
          "aliasSymbol",
          "types",
          "getSymbol",
          "getProperty",
          "getProperties",
          "getCallSignatures",
        ],
      },
    ],
    ignoreDependencies: [
      "@effect/language-service",
      "@tanstack/oracles",
      "@material-symbols/svg-400",
      "modern-web-guidance",
    ],
    framework: [
      {
        name: "repository-tools",
        enablers: ["vite-plus"],
        toolingDependencies: ["@ast-grep/cli", "eslint-plugin-no-comments"],
      },
      {
        name: "shared-actions",
        detection: { type: "fileExists", pattern: ".github/shared-actions/*/action.yml" },
        entryPointRole: "runtime",
        entryPoints: [".github/shared-actions/*/*.ts"],
      },
    ],
    typeAware: {
      apiEntryPoints: ["vite.config.ts"],
    },
  },
  run: {
    remoteCache: "https://task-cache.masseater.dev/projects",
  },
  gitHooks: {
    "pre-commit": [
      "GOMEMLIMIT=4GiB vp staged",
      "vp run --filter @r_masseater/h56m build",
      "vp exec msch --staged",
    ],
  },
});

export default defineConfig({
  ...built,
  test: {
    ...built.test,
    projects: [
      ...built.test.projects,
      { test: { name: "actions", root: ".github/shared-actions", include: ["*/*.test.ts"] } },
    ],
  },
  skills: {
    "artouc/stop-describe-ui": {
      commit: "251a859f6e40645030e1ae69fa4b501c851eac9c",
      root: "skills",
      skills: ["stop-describing-ui"],
    },
    "Effect-TS/skills": {
      commit: "155c50c911f9c99c294ef8a4461981c5bbe6453e",
      root: "skills",
      skills: ["effect-ts"],
    },
    "elysiajs/skills": {
      commit: "1466d85aa4f2a0fec91f71311e65bbfa91aa7dc5",
      skills: ["elysiajs"],
    },
    "philtzjp/skills": {
      commit: "4a73f2709ee080c92db962f4e0c7e65b26541132",
      root: ".agents/skills",
      skills: ["conventions", "github", "japanese"],
    },
    "shadcn-ui/ui": {
      commit: "e6e247e855b0a72d056db5645541a39399ddf6da",
      root: "skills",
      skills: ["shadcn"],
    },
  },
});
