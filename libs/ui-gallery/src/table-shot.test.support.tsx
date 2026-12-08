import { Array as Arr, pipe } from "effect";
import type { ReactNode } from "react";

import { Labeled } from "./labeled.test.support.tsx";
import { SampleTable } from "./sample-table.test.support.tsx";
import { Shot } from "./shot.test.support.tsx";

/** @hime5 ui-gallery.test.table-shot.variants Table looks the screenshot shows, each under its own label. */
const VARIANTS = ["plain", "tinted", "ruled", "compact"] as const;

export const TableShot = (): ReactNode => (
  <Shot width="w-160">
    {pipe(
      VARIANTS,
      Arr.map((variant) => (
        <Labeled key={variant} name={`variant="${variant}"`}>
          <SampleTable variant={variant} />
        </Labeled>
      )),
    )}
  </Shot>
);
