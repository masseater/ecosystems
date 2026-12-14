#!/usr/bin/env node
import { enableCompileCache } from "node:module";

enableCompileCache();

const { runCheckRelease } = await import("#/check-release.ts");

runCheckRelease(`${import.meta.dirname}/..`);
