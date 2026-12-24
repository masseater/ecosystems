import type { Option } from "effect";

import type { Inline } from "./inline.ts";

/** @hime5 calduren.site.lines.callout-kind */
export type CalloutKind = "note" | "tip" | "important" | "warning" | "caution";
/** @hime5 calduren.site.lines.align */
export type Align = "left" | "center" | "right" | "none";

/** @hime5 calduren.site.lines.item */
export interface Item {
  readonly checked: Option.Option<boolean>;
  readonly blocks: readonly Block[];
}

/** @hime5 calduren.site.lines.block */
export type Block =
  | { readonly type: "heading"; readonly level: number; readonly content: readonly Inline[] }
  | { readonly type: "paragraph"; readonly content: readonly Inline[] }
  | { readonly type: "code"; readonly lang: string; readonly text: string }
  | {
      readonly type: "list";
      readonly ordered: boolean;
      readonly start: number;
      readonly items: readonly Item[];
    }
  | { readonly type: "quote"; readonly children: readonly Block[] }
  | { readonly type: "callout"; readonly kind: CalloutKind; readonly children: readonly Block[] }
  | {
      readonly type: "table";
      readonly align: readonly Align[];
      readonly head: readonly (readonly Inline[])[];
      readonly rows: readonly (readonly (readonly Inline[])[])[];
    }
  | { readonly type: "footnotes"; readonly notes: readonly (readonly Block[])[] }
  | { readonly type: "hr" };
