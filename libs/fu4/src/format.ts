import type { Diagnostic } from "#/config/index.ts";

/**
 * Renders a finding as a path:line:column line followed by its message and rule, the form editors
 * and terminals link.
 */
export const format = (diagnostic: Diagnostic): string =>
  `${diagnostic.path}:${String(diagnostic.line)}:${String(diagnostic.column)}: ${diagnostic.message} [${diagnostic.rule}]`;
