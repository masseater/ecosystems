/** @hime5 repo-kit.vocabulary.literal-value */
export type LiteralValue = string | number;

/** @hime5 repo-kit.vocabulary.vocabulary */
export interface Vocabulary {
  readonly values: readonly LiteralValue[];
  readonly admitsUnnamedValues: boolean;
}
