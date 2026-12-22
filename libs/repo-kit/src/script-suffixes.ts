/** @hime5 repo-kit.script-suffixes.declarations-suffixes */
export const DECLARATIONS_SUFFIXES: readonly string[] = [
  ".d.ts",
  ".d.mts",
  ".d.cts",
  ".ts",
  ".tsx",
  ".mts",
  ".mtsx",
  ".cts",
  ".ctsx",
];

/** @hime5 repo-kit.script-suffixes.script-suffixes */
export const SCRIPT_SUFFIXES: readonly (readonly [string, string])[] = [
  [".js", ".d.ts"],
  [".mjs", ".d.mts"],
  [".cjs", ".d.cts"],
];
