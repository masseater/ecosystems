import { String as Str, pipe } from "effect";

import type { Audit } from "#/presets/audit-workflows/audit.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import { atPath, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withinText, withKeys } from "#/presets/audit-workflows/location.ts";
import { repoLocation } from "#/presets/audit-workflows/pre-commit.ts";

/** @hime5 fu4.insecure-url-scheme.meta Identifier and summary of the audit for pre-commit repositories fetched over an unencrypted scheme. */
const meta = {
  ident: "insecure-url-scheme",
  desc: "use of an insecure scheme within a URL",
} as const;

/** @hime5 fu4.insecure-url-scheme.insecure-schemes URL schemes that fetch code without transport security. */
const INSECURE = new Set(["http", "git"]);

/** @hime5 fu4.insecure-url-scheme.trailing-colon Colon that ends a URL protocol, removed to compare the bare scheme. */
const TRAILING_COLON = /:$/u;

/** @hime5 fu4.insecure-url-scheme.audit Audit that flags pre-commit repositories cloned over http or git, where the code can be tampered with in transit. */
export const insecureUrlScheme: Audit = {
  ...meta,
  preCommitRepo: (repo) => {
    if (repo.model.type !== "remote" || repo.model.target.type !== "url") {
      return [];
    }
    const { url: remote } = repo.model.target;
    const scheme = Str.replace(TRAILING_COLON, "")(remote.protocol);
    if (!INSECURE.has(scheme)) {
      return [];
    }
    const annotation = `repository URL uses an insecure scheme: "${scheme}"`;
    const url = withinText(remote.href);
    return [
      pipe(
        finding(meta),
        confidence(SEVERITY.high),
        severity(SEVERITY.high),
        atPath(repoLocation(repo), primary, withKeys("repo"), annotated(annotation), url),
      ),
    ];
  },
};
