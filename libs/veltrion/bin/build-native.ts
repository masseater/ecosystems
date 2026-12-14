#!/usr/bin/env node
import { enableCompileCache } from "node:module";

enableCompileCache();

const { runBuildNative } = await import("#/build-native.ts");

runBuildNative({
  packageDir: `${import.meta.dirname}/..`,
  workspaceDir: `${import.meta.dirname}/../../..`,
});
