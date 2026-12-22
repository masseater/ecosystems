import type { Comment, Program } from "oxc-parser";

import { checkProgram } from "#/draft/index.ts";
import type { Language } from "#/language/index.ts";

/** @hime5 quorvane.lint-plugin.first-column */
const FIRST_COLUMN = 1;

/** @hime5 quorvane.lint-plugin.context */
export interface Context {
  readonly sourceCode: {
    readonly text: string;
    readonly ast: Program;
    readonly getAllComments: () => readonly Comment[];
  };
  readonly report: (problem: {
    readonly message: string;
    readonly loc: { readonly line: number; readonly column: number };
  }) => void;
}

/** @hime5 quorvane.lint-plugin.plugin */
export interface LintPlugin {
  readonly meta: { readonly name: string };
  readonly rules: {
    readonly draft: { readonly create: (context: Context) => { readonly Program: () => void } };
  };
}

const reportDraft = <Root>(language: Language<Root>, context: Context): void => {
  const { text, ast, getAllComments } = context.sourceCode;
  const { diagnostics } = checkProgram(language, text, {
    program: ast,
    comments: getAllComments(),
  });
  for (const found of diagnostics) {
    context.report({
      message: `${found.code} ${found.message}`,
      loc: { line: found.line, column: found.column - FIRST_COLUMN },
    });
  }
};

export const lintPluginOf = <Root>(language: Language<Root>): LintPlugin => ({
  meta: { name: language.name },
  rules: {
    draft: {
      create: (context: Context): { readonly Program: () => void } => ({
        Program: (): void => {
          reportDraft(language, context);
        },
      }),
    },
  },
});
