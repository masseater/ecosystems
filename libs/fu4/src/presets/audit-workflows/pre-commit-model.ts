export interface RemoteUrl {
  readonly href: string;
  readonly protocol: string;
  readonly hostname: string;
  readonly pathname: string;
}

export type RemoteTarget =
  | { readonly type: "url"; readonly url: RemoteUrl }
  | { readonly type: "scp"; readonly raw: string; readonly host: string; readonly path: string }
  | { readonly type: "path"; readonly path: string; readonly url: RemoteUrl };

export type RepoModel =
  | {
      readonly type: "remote";
      readonly repo: string;
      readonly target: RemoteTarget;
      readonly rev: string;
    }
  | { readonly type: "special"; readonly repo: string };

export interface PreCommitConfigModel {
  readonly repos: readonly RepoModel[];
}

export interface PreCommitHooksModel {
  readonly hooks: readonly string[];
}
