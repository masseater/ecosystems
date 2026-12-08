import type { Fu4Config } from "#/config/index.ts";

declare module "vite" {
  interface UserConfig {
    readonly fu4?: Fu4Config;
  }
}

export type { Fu4Config } from "#/config/index.ts";
