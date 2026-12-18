import { DISPATCH_INPUT_TYPE } from "./types.ts";

/** @hime5 fu4.reusable-model.call-input-kind-by-name */
export const CALL_INPUT_KIND = {
  any: "any",
  boolean: DISPATCH_INPUT_TYPE.boolean,
  number: DISPATCH_INPUT_TYPE.number,
  string: DISPATCH_INPUT_TYPE.string,
} as const;

export type CallInputKind = (typeof CALL_INPUT_KIND)[keyof typeof CALL_INPUT_KIND];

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
