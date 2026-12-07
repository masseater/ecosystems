import type { Option } from "effect";
import type { AstNode } from "langium";

import type { Edit, Hit, Note, Slice } from "#/song/index.ts";

/** Source behind a line, deciding whether its events become notes, kit hits, slices or edits. */
export type LineKind =
  | { readonly kind: "kit"; readonly voices: readonly string[]; readonly kit: string }
  | { readonly kind: "instrument" }
  | { readonly kind: "audio" }
  | { readonly kind: "master" };

/** Timing and source position shared by everything a line places. */
export interface Placed {
  readonly offset: number;
  readonly length: number;
  readonly nudgeMilliseconds: number;
  readonly nudgeSeconds: number;
  readonly sourceLine: number;
  readonly sourceColumn: number;
}

/** Note attributes carried from the written sounding onto a placed note, plus any tie. */
export type NoteFields = Pick<
  Note,
  "velocity" | "releaseVelocity" | "gate" | "articulation" | "lyric" | "bend" | "params" | "args"
> & { readonly tie: Option.Option<AstNode> };

/** Pitched note placed on a line before ties are resolved. */
export type NoteItem = Placed &
  NoteFields &
  Pick<Note, "midi" | "cents" | "spelling"> & { readonly kind: "note" };

/** Anything a line places before assembly: a note, a kit hit, an audio slice or an audio edit. */
export type Item =
  | NoteItem
  | (Placed &
      Pick<Hit, "voice" | "velocity" | "releaseVelocity" | "bend" | "params" | "args"> & {
        readonly kind: "hit";
        readonly tie: Option.Option<AstNode>;
      })
  | (Placed & Pick<Slice, "sample" | "index" | "velocity" | "params"> & { readonly kind: "slice" })
  | (Placed & Pick<Edit, "edit" | "every" | "fadeMilliseconds"> & { readonly kind: "edit" });
