import type { Constant, Item } from "#/rust-item/index.ts";

/** @hime5 tarquelo.rendering.rendering */
export interface Rendering {
  readonly header: string;
  readonly derive: readonly string[];
  readonly items: readonly Item[];
  readonly imported: readonly Item[];
  readonly external: Readonly<Record<string, string>>;
  readonly constants: readonly Constant[];
}
