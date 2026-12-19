/** @hime5 node-repo.shell-commands.simple */
export interface Simple {
  readonly words: readonly string[];
  readonly redirectTargets: readonly string[];
}

/** @hime5 node-repo.shell-commands.program */
export interface Program {
  readonly name: string;
  readonly args: readonly string[];
}

/** @hime5 node-repo.shell-commands.piped-simple */
export interface PipedSimple extends Simple {
  readonly input: readonly string[];
}

/** @hime5 node-repo.shell-commands.launch */
export interface Launch {
  readonly at: number;
  readonly fed: boolean;
}
