#!/usr/bin/env node
import { runMain } from "@r_masseater/masseater-utils/node-main";
import { Command } from "effect/cli";

import { cli } from "#/app/cli.ts";
import pkg from "#package.json" with { type: "json" };

cli.pipe(Command.run({ version: pkg.version }), runMain(pkg.name));
