import { runMain } from "@r_masseater/masseater-utils/node-main";
import manifest from "@r_masseater/song-format/package.json" with { type: "json" };
import { Effect, Schema } from "effect";
import { Command, Flag } from "effect/cli";
import { inject } from "langium";
import { createDefaultModule, createDefaultSharedModule, startLanguageServer } from "langium/lsp";
import { NodeFileSystem } from "langium/node";
import { createConnection, ProposedFeatures } from "vscode-languageserver/node";

import { FumxModule, registerChecks } from "#/features/read-song/index.ts";
import { FumxGeneratedModule, FumxGeneratedSharedModule } from "#generated/langium/module.ts";

const NAME = "fumx-language-server";

const taggedError = Schema.TaggedError;

class MissingTransport extends taggedError<MissingTransport, { readonly brand: unique symbol }>()(
  "MissingTransport",
  { message: Schema.String },
) {}

const startServer = (): void => {
  const connection = createConnection(ProposedFeatures.all);
  const shared = inject(
    createDefaultSharedModule({ connection, ...NodeFileSystem }),
    FumxGeneratedSharedModule,
  );
  const fumx = inject(createDefaultModule({ shared }), FumxGeneratedModule, FumxModule);
  shared.ServiceRegistry.register(fumx);
  registerChecks(fumx);
  startLanguageServer(shared);
};

const command = Command.make(
  NAME,
  {
    stdio: Flag.Boolean("stdio").pipe(
      Flag.withDescription("Speak the Language Server Protocol over standard input and output"),
      Flag.withDefault(false),
    ),
    clientProcessId: Flag.Int("clientProcessId").pipe(
      Flag.withDescription("The editor's process id, which the editor passes on its own"),
      Flag.optional,
    ),
  },
  ({ stdio }) => {
    if (!stdio) {
      return Effect.fail(
        MissingTransport.make({ message: "start it with --stdio, the way an editor does" }),
      );
    }
    return Effect.sync(startServer).pipe(Effect.andThen(Effect.never));
  },
);

export const serveLanguage = (): void => {
  command.pipe(Command.run({ version: manifest.version }), runMain(NAME));
};
