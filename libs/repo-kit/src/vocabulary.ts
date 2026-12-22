/** @hime5 repo-kit.vocabulary.value */
export type Value = string | number;

/** @hime5 repo-kit.vocabulary.vocabulary */
export interface Vocabulary {
  readonly values: readonly Value[];
  readonly admitsUnnamedValues: boolean;
}
