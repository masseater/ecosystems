#!/usr/bin/env node
import { Array as Arr, String as Str, pipe } from "effect";

import { buildAddon } from "#/app/index.ts";

const packageDir = process.cwd();
const binary = pipe(packageDir, Str.split(/[\\/]/u), Arr.lastNonEmpty);

buildAddon({
  crate: `${binary}-node`,
  binary,
  packageDir,
  workspaceDir: `${import.meta.dirname}/../../..`,
});
