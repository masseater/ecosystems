/**
 * Parts of a URL a pre-commit repository is fetched from, kept so rules can check its scheme and
 * host.
 */
export interface RemoteUrl {
  readonly href: string;
  readonly protocol: string;
  readonly hostname: string;
  readonly pathname: string;
}

/** Where a remote pre-commit repository lives: a URL, an scp-style git address, or a local path. */
export type RemoteTarget =
  | { readonly type: "url"; readonly url: RemoteUrl }
  | { readonly type: "scp"; readonly raw: string; readonly host: string; readonly path: string }
  | { readonly type: "path"; readonly path: string; readonly url: RemoteUrl };

/**
 * A repository entry of a pre-commit configuration, either a remote one pinned to a revision or a
 * special local or meta one.
 */
export type RepoModel =
  | {
      readonly type: "remote";
      readonly repo: string;
      readonly target: RemoteTarget;
      readonly rev: string;
    }
  | { readonly type: "special"; readonly repo: string };

/** Decoded pre-commit configuration, listing the repositories whose hooks it runs. */
export interface PreCommitConfigModel {
  readonly repos: readonly RepoModel[];
}

/** Decoded pre-commit hooks manifest, listing the ids of the hooks it provides. */
export interface PreCommitHooksModel {
  readonly hooks: readonly string[];
}
