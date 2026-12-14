import { contentImport } from "@r_masseater/node-repo/mapped-import/vite";
import type { Plugin } from "vite-plus";

import type { FumxConfig } from "#/check-songs/index.ts";

import { fumxContent } from "./content.ts";

declare module "vite" {
  interface UserConfig {
    readonly fumx?: FumxConfig;
  }
}

export const fumx = (): Plugin => contentImport(fumxContent);
