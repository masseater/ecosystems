import type { Effect } from "effect";

import type { ReadError } from "./read-error.ts";

/** @hime5 injection-bisect.parser.span */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/** @hime5 injection-bisect.parser.decoded-text */
export interface DecodedText {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** @hime5 injection-bisect.parser.unit */
export type Unit =
  | (Span & { readonly kind: "prose"; readonly decoded?: readonly DecodedText[] })
  | (Span & { readonly kind: "whole"; readonly decoded?: readonly DecodedText[] })
  | (Span & { readonly kind: "nested"; readonly format: string });

/** @hime5 injection-bisect.parser.parser */
export interface Parser {
  readonly format: string;
  readonly extensions: readonly string[];
  readonly aliases?: readonly string[];
  readonly accepts: (text: string) => boolean;
  readonly unitsOf: (text: string) => readonly Unit[];
}

/** @hime5 injection-bisect.parser.unreadable */
export interface Unreadable {
  readonly name: string;
  readonly reason: string;
}

/** @hime5 injection-bisect.parser.document */
export interface Document {
  readonly text: string;
  readonly format: string;
  readonly unreadable?: readonly Unreadable[];
}

/** @hime5 injection-bisect.parser.reader */
export interface Reader {
  readonly format: string;
  readonly extensions: readonly string[];
  readonly accepts?: (bytes: Uint8Array) => boolean;
  readonly read: (bytes: Uint8Array) => Effect.Effect<Document, ReadError>;
}
