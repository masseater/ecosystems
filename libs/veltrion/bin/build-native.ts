#!/usr/bin/env node
import { runBuildNative } from "#/build-native.ts";

runBuildNative({
  packageDir: `${import.meta.dirname}/..`,
  workspaceDir: `${import.meta.dirname}/../../..`,
});
