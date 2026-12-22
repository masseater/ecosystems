#!/usr/bin/env node
import { start } from "@r_masseater/node-repo/command";
import manifest from "@r_masseater/tako/package.json" with { type: "json" };

start(manifest, import("#/cli.ts"));
