import type { ComponentProps, ReactNode } from "react";

import { cn } from "#/cn.ts";

/** Base classes, per-variant classes and fallback variant from which a badge component is made. */
export type BadgeStyle<Variant extends string> = Readonly<{
  base: string;
  variants: Readonly<Record<Variant, string>>;
  fallback: NoInfer<Variant>;
}>;

/** Span attributes plus the optional variant a badge is drawn in. */
export type BadgeProps<Variant extends string> = ComponentProps<"span"> &
  Readonly<{ variant?: Variant | null | undefined }>;

/** Makes a badge component from a style, so each app defines its own variants once. */
export const badgeOf = <Variant extends string>(
  style: BadgeStyle<Variant>,
): ((props: BadgeProps<Variant>) => ReactNode) => {
  const Badge = ({ className, variant, ...props }: BadgeProps<Variant>): ReactNode => {
    const kind = variant ?? style.fallback;
    return (
      <span
        data-slot="badge"
        data-variant={kind}
        className={cn(style.base, style.variants[kind], className)}
        {...props}
      />
    );
  };
  return Badge;
};
