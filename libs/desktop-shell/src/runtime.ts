import { KeyValueStore } from "effect/persistence";
import { Atom } from "effect/reactivity";

/** @hime5 desktop-shell.runtime.atom-runtime Atom runtime backed by browser localStorage, so the desktop shell's atoms can persist values between launches. @internal */
export const runtime = Atom.runtime(KeyValueStore.layerStorage(() => globalThis.localStorage));
