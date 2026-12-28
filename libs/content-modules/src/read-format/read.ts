import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { Effect } from "effect";

import type { Format, Reading } from "./format.ts";
import { lookingAt } from "./looked-at.ts";
import type { LookedAt } from "./looked-at.ts";

type Source = Parameters<Format["read"]>[0];

/** @hime5 content-modules.read.read-files */
type ReadFiles = Readonly<{ reading: Reading; lookedAt: LookedAt }>;

/** @internal */
export const read = ({ read: readSource }: Format, source: Source): Effect.Effect<ReadFiles> =>
  lookingAt(source.path, readSource(source)).pipe(
    Effect.map(({ value, lookedAt }) => ({ reading: value, lookedAt })),
    Effect.provide([nodeFileSystem, nodePath]),
  );
