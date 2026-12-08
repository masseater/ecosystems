import { Array as Arr, Boolean as Bool, String as Str } from "effect";

import { secretAudit, total } from "#/presets/audit-workflows/secret-count.ts";
import { matchesPattern } from "#/presets/expression-tree/index.ts";
import type { Spanned } from "#/presets/expression-tree/index.ts";

const isSecrets = matchesPattern("secrets");

/** @hime5 fu4.overprovisioned-secrets.one Count given to a secrets lookup with a computed key, which exposes one secret rather than all of them. */
const ONE = 1;

const isSecretsHead = (head: Spanned): boolean =>
  head.expr.type === "identifier" && Str.toLowerCase(head.expr.name) === "secrets";

const isDynamicIndex = (index: Spanned): boolean =>
  index.expr.type === "index" && index.expr.inner.expr.type !== "literal";

const isDynamicSecretIndex = (parts: readonly Spanned[]): boolean =>
  Arr.match(parts, {
    onEmpty: () => false,
    onNonEmpty: ([head, ...rest]) =>
      isSecretsHead(head) &&
      Arr.match(rest, {
        onEmpty: () => false,
        onNonEmpty: ([index, ...more]) => isDynamicIndex(index) && Arr.isReadonlyArrayEmpty(more),
      }),
  });

/** @hime5 fu4.overprovisioned-secrets.rule Workflow audit that reports passing the entire secrets context to toJSON, which hands every secret to the runner. */
export const overprovisionedSecrets = secretAudit({
  ident: "overprovisioned-secrets",
  desc: "excessively provisioned secrets",
  message: "injects the entire secrets context into the runner",
  func: "tojson",
  hits: (arg: Spanned) => arg.expr.type === "context" && isSecrets(arg.expr),
  context:
    (count) =>
    (expr): number =>
      Bool.match(isDynamicSecretIndex(expr.parts), {
        onTrue: () => ONE,
        onFalse: () => total(count)(expr.parts),
      }),
});
