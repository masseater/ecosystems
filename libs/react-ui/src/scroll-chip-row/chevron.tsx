import type { ReactNode } from "react";

/** Decorative stroked arrow icon drawn from a single SVG path inside an arrow button. */
export const Chevron = ({ path }: Readonly<{ path: string }>): ReactNode => (
  <svg
    aria-hidden="true"
    data-slot="skerm-arrow-icon"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth="2"
    viewBox="0 0 24 24"
  >
    <path d={path} />
  </svg>
);
