import { Array as Arr, Function as Fn, Number as Num, Option, pipe } from "effect";

/**
 * Task name the embedding model expects in the prompt of a retrieval query.
 * @hime5 node-repo.embedding-text.search-task
 */
const SEARCH_TASK = "search result";

/**
 * Title written into a document prompt when the document has none.
 * @hime5 node-repo.embedding-text.no-title
 */
const NO_TITLE = "none";

/**
 * Zero vector length, below which a vector is left as it is instead of normalized.
 * @hime5 node-repo.embedding-text.empty
 */
const EMPTY = 0;

/**
 * Argument count that switches the dual functions between data-first and data-last calls.
 * @hime5 node-repo.embedding-text.arity
 */
const ARITY = 2;

/** Text to embed for retrieval, with an optional title. */
export interface Document {
  readonly text: string;
  readonly title?: string;
}

/** Wraps search text in the prompt the embedding model expects for queries. */
export const asQuery = (text: string): string => `task: ${SEARCH_TASK} | query: ${text}`;

/**
 * Wraps a document's text and title in the prompt the embedding model expects for indexed
 * documents.
 */
export const asDocument = ({ text, title = NO_TITLE }: Document): string =>
  `title: ${title} | text: ${text}`;

/**
 * Sums the products of matching components of two vectors, which is cosine similarity for unit
 * vectors.
 */
export const dot: {
  (right: readonly number[]): (left: readonly number[]) => number;
  (left: readonly number[], right: readonly number[]): number;
} = Fn.dual(ARITY, (left: readonly number[], right: readonly number[]): number =>
  Num.sumAll(Arr.zipWith(left, right, Num.multiply)),
);

/** Scales a vector to unit length so dot products compare direction only. */
const normalize = (vector: readonly number[]): readonly number[] =>
  pipe(
    Math.sqrt(dot(vector, vector)),
    Option.liftPredicate((length) => length > EMPTY),
    Option.match({
      onNone: () => vector,
      onSome: (length) =>
        pipe(
          vector,
          Arr.map((value) => value / length),
        ),
    }),
  );

/**
 * Keeps the first dimensions of a Matryoshka embedding and renormalizes it, trading accuracy for
 * size.
 */
export const truncate: {
  (dimensions: number): (vector: readonly number[]) => readonly number[];
  (vector: readonly number[], dimensions: number): readonly number[];
} = Fn.dual(ARITY, (vector: readonly number[], dimensions: number): readonly number[] =>
  normalize(Arr.take(vector, dimensions)),
);
