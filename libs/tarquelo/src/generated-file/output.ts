import type { reportFindings } from "@r_masseater/node-repo/findings";
import type { Effect, FileSystem, Path, PlatformError } from "effect";

type Finding = Parameters<typeof reportFindings>[0]["findings"][number];

/** @hime5 tarquelo.output.generated */
type Generated = Readonly<{
  source: string;
  copies: (
    file: string,
  ) => Effect.Effect<
    readonly Finding[],
    PlatformError.PlatformError,
    FileSystem.FileSystem | Path.Path
  >;
}>;

/** @internal */
export type Output<Failure> = Readonly<{
  output: URL;
  generated: (header: string) => Effect.Effect<Generated, Failure>;
}>;
