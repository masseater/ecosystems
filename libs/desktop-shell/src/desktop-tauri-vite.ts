import { fileURLToPath } from "node:url";

import { browserTest } from "@r_masseater/react-ui/browser-test/vite";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { Array as Arr, Option, pipe } from "effect";
import type { UserConfig } from "vite-plus";

/**
 * A cache input of a cargo task: a glob relative to the workspace, or the files Vite+ tracks on its
 * own.
 */
export type CargoInput =
  | { readonly pattern: string; readonly base: "workspace" }
  | { readonly auto: true };

/**
 * Folders Tauri writes itself, left out of cargo cache inputs so generated files do not invalidate
 * the cache.
 * @hime5 desktop-shell.desktop-tauri-vite.generated
 */
const GENERATED = ["!src-tauri/gen/**", "!src-tauri/target/**", "!src-tauri/permissions/**"];

/** Vite+ tasks of a Tauri app that build its web screen. */
export const tauriAppTasks = (): NonNullable<NonNullable<UserConfig["run"]>["tasks"]> => ({
  screen: { command: "vp build" },
});

/** One Vite+ task definition as the run config accepts it. */
export type Task = NonNullable<NonNullable<UserConfig["run"]>["tasks"]>[string];

/** Task that runs the Rust tests of the app's crate, cached on the given inputs. */
export const tauriCargoTest = ({
  crate,
  input,
}: Readonly<{ crate: string; input: readonly CargoInput[] }>): Task => ({
  command: `cargo test -p ${crate} --locked`,
  cache: { input: [...input, ...GENERATED], output: [] },
});

/**
 * Resolved path of the release script the desktop shell ships, so app tasks can run it with node.
 * @hime5 desktop-shell.desktop-tauri-vite.release-cli
 */
const RELEASE_CLI = fileURLToPath(import.meta.resolve("@r_masseater/desktop-shell/release-cli"));

/** Shell command that runs a subcommand of the release script. */
const release = (command: string): string => `node ${RELEASE_CLI} ${command}`;

/** Shell command that gathers the built installers of the given bundle kinds for publishing. */
export const bundleCollect = (kinds: readonly string[]): string =>
  release(Arr.join(["bundle-collect", ...kinds], " "));

/**
 * Builds the signed NSIS installer with the release config and collects it for the release.
 * @hime5 desktop-shell.desktop-tauri-vite.windows-installer
 */
const WINDOWS_INSTALLER = `tauri build --config src-tauri/tauri.release.conf.json --bundles nsis && ${bundleCollect(["nsis"])}`;

/**
 * Uncached tasks that build the Windows installer, publish the updater feed and make the updater
 * signing key.
 */
export const tauriReleaseTasks = (): NonNullable<NonNullable<UserConfig["run"]>["tasks"]> => ({
  "release:windows": { command: WINDOWS_INSTALLER, cache: false },
  "release:publish": { command: release("updater-feed"), cache: false },
  "updater-key": { command: release("updater-key"), cache: false },
});

/**
 * Vite settings of a Tauri screen: Tailwind and React, a fixed dev port that Tauri points at, and
 * browser tests at the given viewport when one is set.
 */
export const tauriAppConfig = ({
  devPort,
  viewport,
}: Readonly<{
  devPort: number;
  viewport: Option.Option<Readonly<{ width: number; height: number }>>;
}>): UserConfig => {
  const base: UserConfig = {
    plugins: [tailwindcss(), viteReact()],
    clearScreen: false,
    server: { port: devPort, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  };
  return pipe(
    viewport,
    Option.match({
      onNone: () => base,
      onSome: (size) => ({ ...base, ...browserTest(size) }),
    }),
  );
};
