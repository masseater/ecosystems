import { Option } from "effect";
import type { ReactNode } from "react";

import { headingCountVariants, headingVariants } from "#/heading-class.ts";

type HeadingVariant = NonNullable<NonNullable<Parameters<typeof headingVariants>[0]>["variant"]>;

const Count = ({
  variant,
  value,
}: Readonly<{ variant: HeadingVariant; value: number | string | undefined }>): ReactNode =>
  Option.match(Option.fromUndefinedOr(value), {
    onNone: () => false,
    onSome: (shown) => <span className={headingCountVariants({ variant })}>{shown}</span>,
  });

/** @hime5 react-ui.heading.mark */
const MARK = (
  <span aria-hidden="true" className="bg-primary h-6 w-1.5 rounded-full" data-slot="heading-mark" />
);

/** @hime5 react-ui.heading.marks */
const MARKS = { marked: MARK, ruled: false } as const satisfies Record<HeadingVariant, ReactNode>;

export const Heading = ({
  variant,
  count,
  children,
}: Readonly<{
  variant: HeadingVariant;
  count?: number | string | undefined;
  children: ReactNode;
}>): ReactNode => (
  <h2 className={headingVariants({ variant })} data-slot="heading">
    {MARKS[variant]}
    {children}
    <Count variant={variant} value={count} />
  </h2>
);
