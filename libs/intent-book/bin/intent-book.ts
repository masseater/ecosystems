import manifest from "@r_masseater/intent-book/package.json" with { type: "json" };
import { start } from "@r_masseater/node-repo/command";

start(manifest, import("#/cli.ts"));
