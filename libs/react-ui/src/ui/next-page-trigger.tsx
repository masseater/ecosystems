import { Array, Option, pipe } from "effect";
import { constVoid } from "effect/Function";
import { useCallback } from "react";
import type { ReactNode, RefCallback } from "react";

/**
 * Observer margin that fires one viewport height before the sentinel scrolls into view, so the next
 * page loads early.
 * @hime5 react-ui.next-page-trigger.lookahead-margin
 */
const AHEAD = { rootMargin: "0px 0px 100% 0px" } as const;

/**
 * Invisible sentinel at the end of a list that calls back when it nears the viewport, for infinite
 * scrolling.
 */
export const NextPageTrigger = ({ onVisible }: Readonly<{ onVisible: () => void }>): ReactNode => {
  const watch: RefCallback<HTMLDivElement> = useCallback(
    (element) => {
      const observer = new IntersectionObserver((entries) => {
        if (
          pipe(
            entries,
            Array.some(({ isIntersecting }) => isIntersecting),
          )
        ) {
          onVisible();
        }
      }, AHEAD);
      return Option.match(Option.fromNullOr(element), {
        onNone: () => constVoid,
        onSome: (target) => {
          observer.observe(target);
          return () => {
            observer.disconnect();
          };
        },
      });
    },
    [onVisible],
  );
  return <div ref={watch} className="h-px shrink-0" />;
};
