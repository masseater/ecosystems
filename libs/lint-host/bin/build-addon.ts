#!/usr/bin/env node
import { Array as Arr, String as Str, pipe } from "effect";

import { buildAddon } from "#/index.ts";

/** Package being built, taken from where the command runs. */
const packageDir = process.cwd();

/** Addon name, which is the package folder name. */
const binary = pipe(packageDir, Str.split(/[\\/]/u), Arr.lastNonEmpty);

buildAddon({
  crate: `${binary}-node`,
  binary,
  packageDir,
  workspaceDir: `${import.meta.dirname}/../../..`,
});
