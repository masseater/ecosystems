import { CONCEPT_TAG } from "@r_masseater/hime5";
import type { UserConfig } from "vite-plus";

type LintRules = NonNullable<NonNullable<UserConfig["lint"]>["rules"]>;

const DOCUMENTED_DEFINITIONS = [
  "Program > VariableDeclaration",
  "Program > ExportNamedDeclaration > VariableDeclaration",
  "TSInterfaceDeclaration",
  "TSTypeAliasDeclaration",
  "TSEnumDeclaration",
];

export const jsdocRules = {
  "jsdoc-js/require-jsdoc": ["error", { publicOnly: false, contexts: DOCUMENTED_DEFINITIONS }],
  "jsdoc-js/require-description": [
    "error",
    { contexts: [...DOCUMENTED_DEFINITIONS, "FunctionDeclaration"] },
  ],
  "jsdoc-js/informative-docs": "error",
  "jsdoc/check-tag-names": ["error", { definedTags: [CONCEPT_TAG, "stability"] }],
  "eslint/max-lines": ["error", { max: 300, skipComments: true }],
  "eslint/max-lines-per-function": ["error", { max: 50, skipComments: true }],
  "jsdoc/require-param": "off",
  "jsdoc/require-returns": "off",
} satisfies LintRules;
