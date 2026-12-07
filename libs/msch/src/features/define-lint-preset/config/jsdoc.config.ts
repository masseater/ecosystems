import { CONCEPT_TAG } from "@r_masseater/ya145";
import type { UserConfig } from "vite-plus";

type LintRules = NonNullable<NonNullable<UserConfig["lint"]>["rules"]>;

const DOCUMENTED_DEFINITIONS = [
  "Program > VariableDeclaration",
  "Program > ExportNamedDeclaration > VariableDeclaration",
  "TSInterfaceDeclaration",
  "TSTypeAliasDeclaration",
  "TSEnumDeclaration",
];

const DOC_ONLY_TAGS = ["inheritdoc", "internal", CONCEPT_TAG, "stability"];

export const jsdocRules = {
  "jsdoc-js/require-jsdoc": ["error", { publicOnly: false, contexts: DOCUMENTED_DEFINITIONS }],
  "jsdoc-js/require-description": [
    "error",
    { contexts: [...DOCUMENTED_DEFINITIONS, "FunctionDeclaration"] },
  ],
  "jsdoc-js/informative-docs": "error",
  "jsdoc/check-tag-names": ["error", { definedTags: [CONCEPT_TAG, "stability"] }],
  "jsdoc/require-param": ["error", { exemptedBy: DOC_ONLY_TAGS }],
  "jsdoc/require-returns": ["error", { exemptedBy: DOC_ONLY_TAGS }],
} satisfies LintRules;
