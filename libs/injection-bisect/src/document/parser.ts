import type { Effect } from "effect";

import type { ReadError } from "./read-error.ts";

/** Half-open range of character offsets in a document's text. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/**
 * Piece of a document to check for injected instructions: prose, the whole text, or content in
 * another format to parse again.
 */
export type Unit =
  | (Span & { readonly kind: "prose" })
  | (Span & { readonly kind: "whole" })
  | (Span & { readonly kind: "nested"; readonly format: string });

/**
 * Text format with its file extensions, a test that recognizes it and a function that splits it
 * into units.
 */
export interface Parser {
  readonly format: string;
  readonly extensions: readonly string[];
  readonly aliases?: readonly string[];
  readonly accepts: (text: string) => boolean;
  readonly unitsOf: (text: string) => readonly Unit[];
}

/**
 * Embedded part of a document that could not be read, with the reason, so the caller knows what was
 * not checked.
 */
export interface Unreadable {
  readonly name: string;
  readonly reason: string;
}

/** Text extracted from a file together with the format it should be parsed as. */
export interface Document {
  readonly text: string;
  readonly format: string;
  readonly unreadable?: readonly Unreadable[];
}

/** Binary file format that can be turned into a text document before it is split into units. */
export interface Reader {
  readonly format: string;
  readonly extensions: readonly string[];
  readonly accepts?: (bytes: Uint8Array) => boolean;
  readonly read: (bytes: Uint8Array) => Effect.Effect<Document, ReadError>;
}
