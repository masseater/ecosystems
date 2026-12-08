import { Option } from "effect";
import type { ReactNode } from "react";

import { HEADING_MARK_CLASS, headingCountVariants, headingVariants } from "#/heading-class.ts";
import type { HeadingVariant } from "#/heading-class.ts";

const Count = ({
  variant,
  value,
}: Readonly<{ variant: HeadingVariant; value: number | string | undefined }>): ReactNode =>
  Option.match(Option.fromUndefinedOr(value), {
    onNone: () => false,
    onSome: (shown) => <span className={headingCountVariants({ variant })}>{shown}</span>,
  });

/** @hime5 react-ui.heading.mark Decorative bar placed before a marked heading and hidden from screen readers. */
const MARK = <span aria-hidden="true" className={HEADING_MARK_CLASS} data-slot="heading-mark" />;

/** @hime5 react-ui.heading.marks Leading decoration each heading style shows: the bar for marked headings and nothing for ruled ones. */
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
