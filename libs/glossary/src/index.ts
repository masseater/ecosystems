/** @hime5 glossary.markdown-extension */
export const MARKDOWN_EXTENSION = ".md";

/** @hime5 glossary.json-extension */
export const JSON_EXTENSION = ".json";

/** @hime5 glossary.typescript-extension */
export const TYPESCRIPT_EXTENSION = ".ts";

/** @hime5 glossary.git-head */
export const GIT_HEAD = "HEAD";

/** @hime5 glossary.skill-file */
export const SKILL_FILE = "SKILL.md";

/** @hime5 glossary.agents-file */
export const AGENTS_FILE = "AGENTS.md";

/** @hime5 glossary.claude-file */
export const CLAUDE_FILE = "CLAUDE.md";

/** @hime5 glossary.package-json-file */
export const PACKAGE_JSON_FILE = "package.json";

/** @hime5 glossary.pnpm-workspace-file */
export const PNPM_WORKSPACE_FILE = "pnpm-workspace.yaml";

/** @hime5 glossary.tsconfig-file */
export const TSCONFIG_FILE = "tsconfig.json";

/** @hime5 glossary.vite-config-file */
export const VITE_CONFIG_FILE = "vite.config.ts";

/** @hime5 glossary.test-file-marker */
export const TEST_FILE_MARKER = ".test";

/** @hime5 glossary.script-extensions */
export const SCRIPT_EXTENSIONS = [
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
] as const;

/** @hime5 glossary.node-modules-directory */
export const NODE_MODULES_DIRECTORY = "node_modules";

/** @hime5 glossary.dependency-section */
export const DEPENDENCY_SECTION = {
  dependencies: "dependencies",
  devDependencies: "devDependencies",
  optionalDependencies: "optionalDependencies",
  peerDependencies: "peerDependencies",
} as const;

/** @hime5 glossary.dependency-sections */
export const DEPENDENCY_SECTIONS = [
  DEPENDENCY_SECTION.dependencies,
  DEPENDENCY_SECTION.devDependencies,
  DEPENDENCY_SECTION.optionalDependencies,
  DEPENDENCY_SECTION.peerDependencies,
] as const;

/** @hime5 glossary.runtime-sections */
export const RUNTIME_SECTIONS = [
  DEPENDENCY_SECTION.dependencies,
  DEPENDENCY_SECTION.peerDependencies,
  DEPENDENCY_SECTION.optionalDependencies,
] as const;
