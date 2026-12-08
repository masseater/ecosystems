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

/** @hime5 fu4.source.source-text-index String index of the whole source text in the encoded buffer. */
const EMPTY = 0;

/** @hime5 fu4.source.buffer-start Offset where the encoded buffer begins. */
const START = 0;

/** @hime5 fu4.source.none Word value the native parser writes where a node id is absent. */
export const NONE = 4_294_967_295;

/** @hime5 fu4.source.header-words Size in 32-bit words of the header at the start of the encoded buffer. */
export const HEADER_WORDS = 8;

/** @hime5 fu4.source.semantic-words Size in words of one semantic node record. */
export const SEMANTIC_WORDS = 8;

/** @hime5 fu4.source.concrete-words Size in words of one concrete syntax node record. */
export const CONCRETE_WORDS = 8;

/** @hime5 fu4.source.error-words Size in words of one parse error record. */
export const ERROR_WORDS = 3;

/** @hime5 fu4.source.header Word positions of the counts and roots in the buffer header. */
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

/** @hime5 fu4.source.semantic Word positions of the fields of a semantic node record. */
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

/** @hime5 fu4.source.concrete Word positions of the fields of a concrete syntax node record. */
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

/** @hime5 fu4.source.flag Bits of a concrete node's flags word: named, error, missing and extra. */
export const FLAG = { named: 1, error: 2, missing: 4, extra: 8 } as const;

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

/** @hime5 fu4.source.utf16 Encoding of the string blob at the end of the buffer. */
const UTF16 = "utf-16le";

const rootOf = (value: number): Option.Option<number> =>
  Option.liftPredicate(value, (id) => id !== NONE);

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
