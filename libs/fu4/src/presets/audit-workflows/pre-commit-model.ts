/** @hime5 fu4.pre-commit-model.remote-url */
export interface RemoteUrl {
  readonly href: string;
  readonly protocol: string;
  readonly hostname: string;
  readonly pathname: string;
}

/** @hime5 fu4.pre-commit-model.remote-target */
export type RemoteTarget =
  | { readonly type: "url"; readonly url: RemoteUrl }
  | { readonly type: "scp"; readonly raw: string; readonly host: string; readonly path: string }
  | { readonly type: "path"; readonly path: string; readonly url: RemoteUrl };

/** @hime5 fu4.pre-commit-model.repo-model */
export type RepoModel =
  | {
      readonly type: "remote";
      readonly repo: string;
      readonly target: RemoteTarget;
      readonly rev: string;
    }
  | { readonly type: "special"; readonly repo: string };

/** @hime5 fu4.pre-commit-model.pre-commit-config-model */
export interface PreCommitConfigModel {
  readonly repos: readonly RepoModel[];
}

/** @hime5 fu4.pre-commit-model.pre-commit-hooks-model */
export interface PreCommitHooksModel {
  readonly hooks: readonly string[];
}
