import { invoke } from "@tauri-apps/api/core";
import { Effect, Option, Schema } from "effect";

import { McpAccessSchema, OpenedSchema } from "#/media-notes/media-protocol.ts";
import type { McpAccess, Opened } from "#/media-notes/media-protocol.ts";

/**
 * Local alias of the Effect tagged error constructor that the desktop call failure class extends.
 */
const taggedError = Schema.TaggedError;

export class ApiFailed extends taggedError<ApiFailed, { readonly brand: unique symbol }>()(
  "ApiFailed",
  { message: Schema.String },
) {}

/** Shape of an error the Tauri backend returns, carrying a message. */
const RefusalSchema = Schema.Struct({ message: Schema.String });

/** Turns a rejected backend call into a failure, using the backend's message when it sent one. */
const failed = (cause: unknown): ApiFailed =>
  ApiFailed.make({
    message: Option.match(Schema.decodeUnknownOption(RefusalSchema)(cause), {
      onNone: () => String(cause),
      onSome: ({ message }) => message,
    }),
  });

/** Effectful decoder that validates an untyped backend answer. */
type Decode<Value> = (input: unknown) => Effect.Effect<Value, Schema.SchemaError>;

/**
 * Invokes a Tauri command and validates its answer, reporting either problem as a single failure.
 */
const called = <Value>(
  decode: Decode<Value>,
  command: string,
  input: Readonly<Record<string, unknown>>,
): Effect.Effect<Value, ApiFailed> =>
  Effect.tryPromise({ try: () => invoke<unknown>(command, input), catch: failed }).pipe(
    Effect.flatMap(decode),
    Effect.catchTag("SchemaError", (cause) => cause.pipe(failed, Effect.fail)),
  );

/** Validates the backend answer describing media that was opened. */
const decodeOpened = Schema.decodeUnknownEffect(OpenedSchema);

/** Validates the answer of the file picker, which is null when the user cancels. */
const decodeChosen = Schema.decodeUnknownEffect(Schema.NullOr(OpenedSchema));

/** Validates the address and token of the local MCP server. */
const decodeAccess = Schema.decodeUnknownEffect(McpAccessSchema);

/** Asks the desktop backend to open media from a web link. */
export const openLink = (link: string): Effect.Effect<Opened, ApiFailed> =>
  called(decodeOpened, "open_link", { link });

/** Asks the desktop backend to open a local media file. */
export const openFile = (path: string): Effect.Effect<Opened, ApiFailed> =>
  called(decodeOpened, "open_file", { path });

/**
 * Shows the native file picker and opens the picked media, or yields nothing when cancelled.
 * @hime5 desktop-shell.media.choose-file
 */
export const chooseFile: Effect.Effect<Option.Option<Opened>, ApiFailed> = Effect.suspend(() =>
  called(decodeChosen, "choose_file", {}),
).pipe(Effect.map(Option.fromNullishOr));

/**
 * Fetches the address and token agents use to reach the app's MCP server.
 * @hime5 desktop-shell.media.mcp-access
 */
export const mcpAccess: Effect.Effect<McpAccess, ApiFailed> = Effect.suspend(() =>
  called(decodeAccess, "mcp_access", {}),
);
