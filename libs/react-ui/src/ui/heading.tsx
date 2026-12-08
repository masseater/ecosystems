import { Option } from "effect";
import type { ReactNode } from "react";

import { HEADING_MARK_CLASS, headingCountVariants, headingVariants } from "#/heading-class.ts";
import type { HeadingVariant } from "#/heading-class.ts";

/**
 * Number shown after a section heading, such as how many items it holds, rendered only when given.
 */
const Count = ({
  variant,
  value,
}: Readonly<{ variant: HeadingVariant; value: number | string | undefined }>): ReactNode =>
  Option.match(Option.fromUndefinedOr(value), {
    onNone: () => false,
    onSome: (shown) => <span className={headingCountVariants({ variant })}>{shown}</span>,
  });

/**
 * Decorative bar placed before a marked heading and hidden from screen readers.
 * @hime5 react-ui.heading.mark
 */
const MARK = <span aria-hidden="true" className={HEADING_MARK_CLASS} data-slot="heading-mark" />;

/**
 * Leading decoration each heading style shows: the bar for marked headings and nothing for ruled
 * ones.
 * @hime5 react-ui.heading.marks
 */
const MARKS = { marked: MARK, ruled: false } as const satisfies Record<HeadingVariant, ReactNode>;

/** Section h2 in a marked or ruled style with an optional count. */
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
