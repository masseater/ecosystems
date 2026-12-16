import { normalize } from "@r_masseater/quinvaro/vector";
import { Array as Arr, Function as Fn } from "effect";

/** @hime5 node-repo.embedding-text.search-task */
const SEARCH_TASK = "search result";

/** @hime5 node-repo.embedding-text.no-title */
const NO_TITLE = "none";

/** @hime5 node-repo.embedding-text.arity */
const ARITY = 2;

/** @hime5 node-repo.embedding-text.document */
export interface Document {
  readonly text: string;
  readonly title?: string;
}

export const asQuery = (text: string): string => `task: ${SEARCH_TASK} | query: ${text}`;

export const asDocument = ({ text, title = NO_TITLE }: Document): string =>
  `title: ${title} | text: ${text}`;

export const truncate: {
  (dimensions: number): (vector: readonly number[]) => readonly number[];
  (vector: readonly number[], dimensions: number): readonly number[];
} = Fn.dual(ARITY, (vector: readonly number[], dimensions: number): readonly number[] =>
  normalize(Arr.take(vector, dimensions)),
);
