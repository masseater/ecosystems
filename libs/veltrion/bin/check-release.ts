#!/usr/bin/env node
import { runCheckRelease } from "#/check-release.ts";

runCheckRelease(`${import.meta.dirname}/..`);
