#!/usr/bin/env node
import { enableCompileCache } from "node:module";

enableCompileCache();

const { runMainWith } = await import("@r_masseater/node-repo/node-main");
const { nodeRepositoryFiles } = await import("@r_masseater/repo-kit/node-repository-files");
const { Command } = await import("effect/cli");
const { cli } = await import("#/cli.ts");
const { default: pkg } = await import("#package.json", { with: { type: "json" } });

cli.pipe(
  Command.run({ version: pkg.version }),
  runMainWith({ serviceName: pkg.name, services: nodeRepositoryFiles }),
);
