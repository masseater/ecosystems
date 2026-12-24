import { useAtomValue } from "@effect/atom-react";
import { Option } from "effect";
import type { ReactNode } from "react";

import { refusedAtom } from "#/open-media/open.ts";

export const Refusal = ({ id }: Readonly<{ id: string }>): ReactNode =>
  Option.match(useAtomValue(refusedAtom), {
    onNone: () => false,
    onSome: ({ message }) => (
      <p id={id} role="alert" className="text-destructive basis-full text-xs">
        {message}
      </p>
    ),
  });
