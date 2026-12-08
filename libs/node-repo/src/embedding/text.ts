import { Array as Arr, Function as Fn, Number as Num, Option, pipe } from "effect";

/** @hime5 node-repo.embedding-text.search-task Task name the embedding model expects in the prompt of a retrieval query. */
const SEARCH_TASK = "search result";

/** @hime5 node-repo.embedding-text.no-title Title written into a document prompt when the document has none. */
const NO_TITLE = "none";

/** @hime5 node-repo.embedding-text.empty Zero vector length, below which a vector is left as it is instead of normalized. */
const EMPTY = 0;

/** @hime5 node-repo.embedding-text.arity Argument count that switches the dual functions between data-first and data-last calls. */
const ARITY = 2;

export interface Document {
  readonly text: string;
  readonly title?: string;
}

export const asQuery = (text: string): string => `task: ${SEARCH_TASK} | query: ${text}`;

export const asDocument = ({ text, title = NO_TITLE }: Document): string =>
  `title: ${title} | text: ${text}`;

export const dot: {
  (right: readonly number[]): (left: readonly number[]) => number;
  (left: readonly number[], right: readonly number[]): number;
} = Fn.dual(ARITY, (left: readonly number[], right: readonly number[]): number =>
  Num.sumAll(Arr.zipWith(left, right, Num.multiply)),
);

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

export const truncate: {
  (dimensions: number): (vector: readonly number[]) => readonly number[];
  (vector: readonly number[], dimensions: number): readonly number[];
} = Fn.dual(ARITY, (vector: readonly number[], dimensions: number): readonly number[] =>
  normalize(Arr.take(vector, dimensions)),
);
