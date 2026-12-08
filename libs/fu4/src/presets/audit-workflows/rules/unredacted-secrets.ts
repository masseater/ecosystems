import { secretAudit, total } from "#/presets/audit-workflows/secret-count.ts";
import { childOf } from "#/presets/expression-tree/index.ts";
import type { Spanned } from "#/presets/expression-tree/index.ts";

const isSecret = childOf("secrets");

/** @hime5 fu4.unredacted-secrets.audit Audit that flags secrets passed through fromJSON, whose derived values escape GitHub's log redaction. */
export const unredactedSecrets = secretAudit({
  ident: "unredacted-secrets",
  desc: "leaked secret values",
  message: "bypasses secret redaction",
  func: "fromjson",
  hits: (arg: Spanned) => arg.expr.type === "context" && isSecret(arg.expr),
  context:
    (count) =>
    (expr): number =>
      total(count)(expr.parts),
});
