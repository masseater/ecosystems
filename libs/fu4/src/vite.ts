import type { Fu4Config } from "#/config/index.ts";

declare module "vite" {
  /** Adds the fu4 linter settings to the Vite config so they can live in vite.config.ts. */
  interface UserConfig {
    readonly fu4?: Fu4Config;
  }
}

export type { Fu4Config } from "#/config/index.ts";
