#!/usr/bin/env node
import { enableCompileCache } from "node:module";

enableCompileCache();

const { runMain } = await import("@r_masseater/node-repo/node-main");
const { Command } = await import("effect/cli");
const { cli } = await import("#/cli.ts");
const { default: pkg } = await import("#package.json", { with: { type: "json" } });

cli.pipe(Command.run({ version: pkg.version }), runMain(pkg.name));
