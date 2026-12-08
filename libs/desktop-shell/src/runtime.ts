import { KeyValueStore } from "effect/persistence";
import { Atom } from "effect/reactivity";

/**
 * @hime5 desktop-shell.runtime.atom-runtime
 * @internal
 */
export const runtime = Atom.runtime(KeyValueStore.layerStorage(() => globalThis.localStorage));
