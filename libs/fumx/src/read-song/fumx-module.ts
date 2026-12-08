import {
  createDefaultCoreModule,
  createDefaultSharedCoreModule,
  EmptyFileSystem,
  inject,
} from "langium";
import type {
  LangiumCoreServices,
  LangiumSharedCoreServices,
  Module,
  PartialLangiumCoreServices,
} from "langium";

import type { FumxAstType } from "#generated/langium/ast.ts";
import { FumxGeneratedModule, FumxGeneratedSharedModule } from "#generated/langium/module.ts";

import { compileSong } from "./compile.ts";
import { missingProblemsOf } from "./imports.ts";
import type { From } from "./problem.ts";
import { scopeProviderOf } from "./scope.ts";
import { SyntaxMessagesModule } from "./syntax-messages.ts";

/**
 * Shared Langium workspace services paired with the language services of fumx, as one reader
 * instance needs them.
 */
export interface FumxServices {
  readonly shared: LangiumSharedCoreServices;
  readonly fumx: LangiumCoreServices;
}

/**
 * Hand-written Langium overrides for fumx, so imported songs resolve references through the custom
 * scope provider.
 * @hime5 fumx.fumx-module.language-module
 */
export const FumxModule: Module<LangiumCoreServices, PartialLangiumCoreServices> = {
  references: { ScopeProvider: scopeProviderOf },
};

/**
 * Hooks song validation into Langium so missing imports and compile problems surface as error
 * diagnostics on their nodes.
 */
export const registerChecks: From<LangiumCoreServices, void> = (fumx) => {
  const { LangiumDocuments } = fumx.shared.workspace;
  const missing = missingProblemsOf((uri) => LangiumDocuments.hasDocument(uri));
  fumx.validation.ValidationRegistry.register<FumxAstType>({
    Song: (song, accept) => {
      for (const problem of [...missing(song), ...compileSong(song).problems]) {
        accept("error", problem.message, { node: problem.node, property: problem.property });
      }
    },
  });
};

/**
 * Builds a fresh in-memory Langium setup for fumx with the generated grammar, custom scoping,
 * friendlier syntax messages and the song checks.
 */
export const createFumxServices = (): FumxServices => {
  const shared = inject(createDefaultSharedCoreModule(EmptyFileSystem), FumxGeneratedSharedModule);
  const fumx = inject(
    createDefaultCoreModule({ shared }),
    FumxGeneratedModule,
    FumxModule,
    SyntaxMessagesModule,
  );
  shared.ServiceRegistry.register(fumx);
  registerChecks(fumx);
  return { shared, fumx };
};
