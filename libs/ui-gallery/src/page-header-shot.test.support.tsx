import type { ReactNode } from "react";

import { BarHeader } from "./bar-header.test.support.tsx";
import { Labeled } from "./labeled.test.support.tsx";
import { Shot } from "./shot.test.support.tsx";
import { StackedHeader } from "./stacked-header.test.support.tsx";

/** Screenshot sheet showing the stacked and bar page header layouts with their labels. */
export const PageHeaderShot = (): ReactNode => (
  <Shot width="w-180">
    <Labeled name='layout="stacked"'>
      <StackedHeader />
    </Labeled>
    <Labeled name='layout="bar"'>
      <BarHeader />
    </Labeled>
  </Shot>
);
