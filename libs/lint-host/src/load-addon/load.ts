import { createRequire } from "node:module";

import { Effect } from "effect";

import type { FailWith } from "#/fail.ts";
import { addonFileOf, platformTarget } from "#/target.ts";

/** Where a linter's native addon is installed and how to recognize and report on it. */
export interface AddonSource<Addon, Failure> {
  readonly packageName: string;
  readonly binary: string;
  readonly from: string;
  readonly isAddon: (value: unknown) => value is Addon;
  readonly failWith: FailWith<Failure>;
}

/** Loads the native addon built for this platform from its installed package. */
export const loadAddon = <Addon, Failure>({
  packageName,
  binary,
  from,
  isAddon,
  failWith,
}: AddonSource<Addon, Failure>): Effect.Effect<Addon, Failure> => {
  const requireFrom = createRequire(from);
  const loadFrom = (specifier: string): Effect.Effect<unknown, Failure> =>
    Effect.try({
      try: (): unknown => requireFrom(specifier),
      catch: failWith(`could not load ${specifier}`),
    });
  return loadFrom(`${packageName}/native/${addonFileOf(binary)}`).pipe(
    Effect.catchCause(() => loadFrom(`${packageName}-${platformTarget}`)),
    Effect.filterOrFail(isAddon, (found) =>
      failWith(`no ${binary} addon for ${platformTarget}`)(found),
    ),
  );
};

/** A native addon that buffers its own telemetry and can flush it. */
export interface Telemetered {
  readonly flushTelemetry: () => Promise<void>;
}

/** One traced call into a native addon. */
export interface AddonCall<Addon extends Telemetered, Result, Failure> {
  readonly addon: Effect.Effect<Addon, Failure>;
  readonly name: string;
  readonly files: number;
  readonly call: (addon: Addon) => Result;
  readonly failWith: FailWith<Failure>;
}

/** Calls a native addon inside a span and flushes the telemetry it recorded. */
export const callAddon = <Addon extends Telemetered, Result, Failure>({
  addon,
  name,
  files,
  call,
  failWith,
}: AddonCall<Addon, Result, Failure>): Effect.Effect<Result, Failure> =>
  addon.pipe(
    Effect.flatMap((loaded) =>
      Effect.try({ try: () => call(loaded), catch: failWith(`${name} could not lint`) }).pipe(
        Effect.tap(() => Effect.promise(() => loaded.flushTelemetry())),
      ),
    ),
    Effect.withSpan(`${name}.native`, { attributes: { [`${name}.files`]: files } }),
  );
