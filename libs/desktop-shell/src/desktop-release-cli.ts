import manifest from "@r_masseater/desktop-shell/package.json" with { type: "json" };
import { start } from "@r_masseater/node-repo/command";

start(manifest, import("#/desktop-release-command.ts"));
