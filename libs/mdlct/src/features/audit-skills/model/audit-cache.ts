import { Effect, FileSystem, Option, Path, Schema, pipe } from "effect";
import { Digest } from "effect/crypto";

import { AUDIT_PROMPT_VERSION, AuditAnswerSchema } from "./audit-prompt.ts";
import type { AuditAnswer, AuditInput } from "./audit-prompt.ts";

const CachedAnswer = Schema.fromJsonString(AuditAnswerSchema);
const decodeCached = Schema.decodeUnknownOption(CachedAnswer);
const encodeCached = Schema.encodeEffect(CachedAnswer);
const encodeKey = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));
const encoder = new TextEncoder();

/** @internal */
export const cacheKeyOf = Effect.fn("cacheKeyOf")(function* cacheKeyOf(
  input: AuditInput,
  model: string,
) {
  const digest = yield* Digest.Digest;
  const json = yield* encodeKey({
    version: AUDIT_PROMPT_VERSION,
    model,
    rule: input.rule,
    text: input.text,
    skills: input.skills,
  }).pipe(Effect.orDie);
  return yield* digest.digestHex(Digest.sha256, encoder.encode(json));
});

/** @internal */
export const readCached = Effect.fn("readCached")(function* readCached(
  directory: string,
  key: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = yield* fs.readFileString(path.join(directory, `${key}.json`)).pipe(Effect.option);
  return pipe(text, Option.flatMap(decodeCached));
});

/** @internal */
export const writeCached = Effect.fn("writeCached")(function* writeCached(
  directory: string,
  key: string,
  answer: AuditAnswer,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = yield* encodeCached(answer).pipe(Effect.orDie);
  yield* fs.makeDirectory(directory, { recursive: true });
  yield* fs.writeFileString(path.join(directory, `${key}.json`), text);
});
