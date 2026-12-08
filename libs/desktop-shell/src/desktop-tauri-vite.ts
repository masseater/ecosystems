import { fileURLToPath } from "node:url";

import { browserTest } from "@r_masseater/react-ui/browser-test/vite";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { Array as Arr, Option, pipe } from "effect";
import type { UserConfig } from "vite-plus";

export type CargoInput =
  | { readonly pattern: string; readonly base: "workspace" }
  | { readonly auto: true };

/** @hime5 desktop-shell.desktop-tauri-vite.generated Folders Tauri writes itself, left out of cargo cache inputs so generated files do not invalidate the cache. */
const GENERATED = ["!src-tauri/gen/**", "!src-tauri/target/**", "!src-tauri/permissions/**"];

export const tauriAppTasks = (): NonNullable<NonNullable<UserConfig["run"]>["tasks"]> => ({
  screen: { command: "vp build" },
});

export type Task = NonNullable<NonNullable<UserConfig["run"]>["tasks"]>[string];

export const tauriCargoTest = ({
  crate,
  input,
}: Readonly<{ crate: string; input: readonly CargoInput[] }>): Task => ({
  command: `cargo test -p ${crate} --locked`,
  cache: { input: [...input, ...GENERATED], output: [] },
});

/** @hime5 desktop-shell.desktop-tauri-vite.release-cli Resolved path of the release script the desktop shell ships, so app tasks can run it with node. */
const RELEASE_CLI = fileURLToPath(import.meta.resolve("@r_masseater/desktop-shell/release-cli"));

const release = (command: string): string => `node ${RELEASE_CLI} ${command}`;

export const bundleCollect = (kinds: readonly string[]): string =>
  release(Arr.join(["bundle-collect", ...kinds], " "));

/** @hime5 desktop-shell.desktop-tauri-vite.windows-installer Builds the signed NSIS installer with the release config and collects it for the release. */
const WINDOWS_INSTALLER = `tauri build --config src-tauri/tauri.release.conf.json --bundles nsis && ${bundleCollect(["nsis"])}`;

export const tauriReleaseTasks = (): NonNullable<NonNullable<UserConfig["run"]>["tasks"]> => ({
  "release:windows": { command: WINDOWS_INSTALLER, cache: false },
  "release:publish": { command: release("updater-feed"), cache: false },
  "updater-key": { command: release("updater-key"), cache: false },
});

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
