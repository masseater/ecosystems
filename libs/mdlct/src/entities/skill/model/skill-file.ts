/** @internal */
export interface SkillFile {
  readonly file: string;
  readonly directory: string;
  readonly package: string;
  readonly text: string;
}

/** @internal */
export interface Repository {
  readonly paths: ReadonlySet<string>;
  readonly skills: ReadonlySet<string>;
}
