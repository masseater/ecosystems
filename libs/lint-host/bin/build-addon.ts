#!/usr/bin/env node
import { enableCompileCache } from "node:module";

enableCompileCache();

const { Array: Arr, String: Str, pipe } = await import("effect");
const { buildAddon } = await import("#/index.ts");

const packageDir = process.cwd();

const binary = pipe(packageDir, Str.split(/[\\/]/u), Arr.lastNonEmpty);

buildAddon({
  crate: `${binary}-node`,
  binary,
  packageDir,
  workspaceDir: `${import.meta.dirname}/../../..`,
});
