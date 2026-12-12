#!/usr/bin/env node
import { runMainWith } from "@r_masseater/node-repo/node-main";
import { nodeRepositoryFiles } from "@r_masseater/repo-kit/node-repository-files";
import { Command } from "effect/cli";

import { cli } from "#/cli.ts";
import pkg from "#package.json" with { type: "json" };

cli.pipe(
  Command.run({ version: pkg.version }),
  runMainWith({ serviceName: pkg.name, services: nodeRepositoryFiles }),
);
