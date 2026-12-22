#!/usr/bin/env node
import manifest from "@r_masseater/agent-effect-plugins/package.json" with { type: "json" };
import { start } from "@r_masseater/node-repo/command";

start(manifest, import("#/cli.ts"));
