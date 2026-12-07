import { KeyValueStore } from "effect/persistence";
import { Atom } from "effect/reactivity";

/**
 * Atom runtime backed by browser localStorage, so the desktop shell's atoms can persist values
 * between launches.
 * @internal
 * @hime5 desktop-shell.runtime.atom-runtime
 */
export const runtime = Atom.runtime(KeyValueStore.layerStorage(() => globalThis.localStorage));
