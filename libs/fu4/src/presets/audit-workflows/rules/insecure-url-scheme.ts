import { String as Str, pipe } from "effect";

import type { Audit } from "#/presets/audit-workflows/audit.ts";
import { atPath, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withinText, withKeys } from "#/presets/audit-workflows/location.ts";
import { repoLocation } from "#/presets/audit-workflows/pre-commit.ts";

const meta = {
  ident: "insecure-url-scheme",
  desc: "use of an insecure scheme within a URL",
} as const;

const INSECURE = new Set(["http", "git"]);
const TRAILING_COLON = /:$/u;

export const insecureUrlScheme: Audit = {
  ...meta,
  preCommitRepo: (repo) => {
    if (repo.model.type !== "remote") {
      return [];
    }
    const scheme = Str.replace(TRAILING_COLON, "")(repo.model.url.protocol);
    if (!INSECURE.has(scheme)) {
      return [];
    }
    const annotation = `repository URL uses an insecure scheme: "${scheme}"`;
    const url = withinText(repo.model.url.href);
    return [
      pipe(
        finding(meta),
        confidence("high"),
        severity("high"),
        atPath(repoLocation(repo), primary, withKeys("repo"), annotated(annotation), url),
      ),
    ];
  },
};
