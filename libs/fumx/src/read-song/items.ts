import type { Option } from "effect";
import type { AstNode } from "langium";

import type { Edit, Hit, Note, Slice } from "#/song/index.ts";

/** @hime5 fumx.items.line-kind */
export type LineKind =
  | { readonly kind: "kit"; readonly voices: readonly string[]; readonly kit: string }
  | { readonly kind: "instrument" }
  | { readonly kind: "audio" }
  | { readonly kind: "master" };

/** @hime5 fumx.items.placed */
export interface Placed {
  readonly offset: number;
  readonly length: number;
  readonly nudgeMilliseconds: number;
  readonly nudgeSeconds: number;
  readonly sourceLine: number;
  readonly sourceColumn: number;
}

/** @hime5 fumx.items.note-fields */
export type NoteFields = Pick<
  Note,
  "velocity" | "releaseVelocity" | "gate" | "articulation" | "lyric" | "bend" | "params" | "args"
> & { readonly tie: Option.Option<AstNode> };

/** @hime5 fumx.items.note-item */
export type NoteItem = Placed &
  NoteFields &
  Pick<Note, "midi" | "cents" | "spelling"> & { readonly kind: "note" };

/** @hime5 fumx.items.item */
export type Item =
  | NoteItem
  | (Placed &
      Pick<Hit, "voice" | "velocity" | "releaseVelocity" | "bend" | "params" | "args"> & {
        readonly kind: "hit";
        readonly tie: Option.Option<AstNode>;
      })
  | (Placed & Pick<Slice, "sample" | "index" | "velocity" | "params"> & { readonly kind: "slice" })
  | (Placed & Pick<Edit, "edit" | "every" | "fadeMilliseconds"> & { readonly kind: "edit" });
