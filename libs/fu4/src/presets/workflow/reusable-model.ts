/** @hime5 fu4.reusable-model.call-input-kind */
export type CallInputKind = "any" | "boolean" | "number" | "string";

/** @hime5 fu4.reusable-model.call-input */
export interface CallInput {
  readonly name: string;
  readonly required: boolean;
  readonly kind: CallInputKind;
}

/** @hime5 fu4.reusable-model.call-secret */
export interface CallSecret {
  readonly name: string;
  readonly required: boolean;
}

/** @hime5 fu4.reusable-model.reusable-metadata */
export interface ReusableMetadata {
  readonly inputs: Readonly<Record<string, CallInput>>;
  readonly outputs: Readonly<Record<string, string>>;
  readonly secrets: Readonly<Record<string, CallSecret>>;
}

/** @hime5 fu4.reusable-model.empty-metadata */
export const EMPTY_METADATA: ReusableMetadata = { inputs: {}, outputs: {}, secrets: {} };
