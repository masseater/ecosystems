import { INPUT_CLASS } from "@r_masseater/react-ui/input-class";
import { NATIVE_SELECT_CLASS } from "@r_masseater/react-ui/native-select-class";
import type { ReactNode } from "react";

import { Shot } from "./shot.test.support.tsx";

/** @hime5 ui-gallery.test.input-shot.option Text of the single choice in the native select of the input screenshot. */
const OPTION = "A select option";

export const InputShot = (): ReactNode => (
  <Shot width="w-120 gap-3">
    <input className={INPUT_CLASS} placeholder="Text input" />
    <input className={INPUT_CLASS} aria-invalid defaultValue="Invalid value" />
    <select className={NATIVE_SELECT_CLASS} defaultValue="a">
      <option value="a">{OPTION}</option>
    </select>
  </Shot>
);
