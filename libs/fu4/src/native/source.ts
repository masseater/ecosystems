import {
  STRING_WORDS,
  WORD,
  aligned,
  fieldsOf,
  spanText,
  wordAt,
  wordsOf,
} from "@r_masseater/lint-host";
import { Option } from "effect";

/**
 * String index of the whole source text in the encoded buffer.
 * @hime5 fu4.source.source-text-index
 */
const EMPTY = 0;

/**
 * Offset where the encoded buffer begins.
 * @hime5 fu4.source.buffer-start
 */
const START = 0;

/**
 * Word value the native parser writes where a node id is absent.
 * @hime5 fu4.source.none
 */
export const NONE = 4_294_967_295;

/**
 * Size in 32-bit words of the header at the start of the encoded buffer.
 * @hime5 fu4.source.header-words
 */
export const HEADER_WORDS = 8;

/**
 * Size in words of one semantic node record.
 * @hime5 fu4.source.semantic-words
 */
export const SEMANTIC_WORDS = 8;

/**
 * Size in words of one concrete syntax node record.
 * @hime5 fu4.source.concrete-words
 */
export const CONCRETE_WORDS = 8;

/**
 * Size in words of one parse error record.
 * @hime5 fu4.source.error-words
 */
export const ERROR_WORDS = 3;

/**
 * Word positions of the counts and roots in the buffer header.
 * @hime5 fu4.source.header
 */
export const HEADER = {
  version: 0,
  semanticCount: 1,
  semanticRoot: 2,
  concreteCount: 3,
  concreteRoot: 4,
  childCount: 5,
  errorCount: 6,
  stringCount: 7,
} as const;

/**
 * Word positions of the fields of a semantic node record.
 * @hime5 fu4.source.semantic
 */
export const SEMANTIC = {
  kind: 0,
  tag: 1,
  value: 2,
  style: 3,
  line: 4,
  column: 5,
  childStart: 6,
  childCount: 7,
} as const;

/**
 * Word positions of the fields of a concrete syntax node record.
 * @hime5 fu4.source.concrete
 */
export const CONCRETE = {
  kind: 0,
  flags: 1,
  start: 2,
  end: 3,
  field: 4,
  parent: 5,
  childStart: 6,
  childCount: 7,
} as const;

/**
 * Bits of a concrete node's flags word: named, error, missing and extra.
 * @hime5 fu4.source.flag
 */
export const FLAG = { named: 1, error: 2, missing: 4, extra: 8 } as const;

/**
 * Read access to the syntax trees, errors and strings that the native parser encoded for one
 * source.
 */
export interface SourceView {
  readonly semanticCount: number;
  readonly semanticRoot: Option.Option<number>;
  readonly concreteCount: number;
  readonly concreteRoot: Option.Option<number>;
  readonly errorCount: number;
  readonly semantic: (id: number, field: number) => number;
  readonly concrete: (id: number, field: number) => number;
  readonly child: (index: number) => number;
  readonly error: (index: number, field: number) => number;
  readonly stringAt: (index: number) => string;
  readonly text: string;
}

/**
 * Encoding of the string blob at the end of the buffer.
 * @hime5 fu4.source.utf16
 */
const UTF16 = "utf-16le";

/** Turns a root word into a node id, or nothing when the tree is empty. */
const rootOf = (value: number): Option.Option<number> =>
  Option.liftPredicate(value, (id) => id !== NONE);

/** Where each section of the encoded buffer starts, with the counts read from the header. */
interface Layout {
  readonly semanticCount: number;
  readonly concreteCount: number;
  readonly errorCount: number;
  readonly semanticAt: number;
  readonly concreteAt: number;
  readonly childAt: number;
  readonly errorAt: number;
  readonly spanAt: number;
  readonly blobAt: number;
}

/** Computes the section offsets of the encoded buffer from its header. */
const layoutOf = (header: Uint32Array): Layout => {
  const fields = fieldsOf(header)(HEADER);
  const { semanticCount, concreteCount, errorCount } = fields;
  const semanticAt = HEADER_WORDS;
  const concreteAt = semanticAt + semanticCount * SEMANTIC_WORDS;
  const childAt = concreteAt + concreteCount * CONCRETE_WORDS;
  const errorAt = childAt + fields.childCount;
  const spanAt = errorAt + errorCount * ERROR_WORDS;
  const blobAt = (spanAt + fields.stringCount * STRING_WORDS) * WORD;
  return {
    semanticCount,
    concreteCount,
    errorCount,
    semanticAt,
    concreteAt,
    childAt,
    errorAt,
    spanAt,
    blobAt,
  };
};

/**
 * Wraps a buffer from the native parser so its nodes, errors and strings can be read without
 * copying.
 */
export const sourceView = (raw: Uint8Array): SourceView => {
  const buffer = aligned(raw);
  const header = wordsOf(buffer)(START, HEADER_WORDS);
  const layout = layoutOf(header);
  const words = wordsOf(buffer)(START, layout.blobAt / WORD);
  const stringAt = spanText(words)(buffer.subarray(layout.blobAt), UTF16)(
    layout.spanAt,
    STRING_WORDS,
  );
  return {
    semanticCount: layout.semanticCount,
    semanticRoot: rootOf(wordAt(header)(HEADER.semanticRoot)),
    concreteCount: layout.concreteCount,
    concreteRoot: rootOf(wordAt(header)(HEADER.concreteRoot)),
    errorCount: layout.errorCount,
    semantic: (id, field) => wordAt(words)(layout.semanticAt + id * SEMANTIC_WORDS + field),
    concrete: (id, field) => wordAt(words)(layout.concreteAt + id * CONCRETE_WORDS + field),
    child: (index) => wordAt(words)(layout.childAt + index),
    error: (index, field) => wordAt(words)(layout.errorAt + index * ERROR_WORDS + field),
    stringAt,
    text: stringAt(EMPTY),
  };
};
