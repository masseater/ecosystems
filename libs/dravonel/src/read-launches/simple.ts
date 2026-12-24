import type { Option } from "effect";

import type { Variables } from "./words.ts";

/** @hime5 dravonel.simple */
export interface Simple {
  readonly words: readonly string[];
  readonly redirectTargets: readonly string[];
  readonly variables: Variables;
  readonly stdin: Option.Option<string>;
}

/** @hime5 dravonel.program */
export interface Program {
  readonly name: string;
  readonly args: readonly string[];
}

/** @hime5 dravonel.piped-simple */
export interface PipedSimple extends Simple {
  readonly input: readonly string[];
}

/** @hime5 dravonel.start */
export interface Start {
  readonly at: number;
  readonly fed: boolean;
  readonly script: Option.Option<string>;
}
