import { Array, Option, pipe } from "effect";
import { constVoid } from "effect/Function";
import { useCallback } from "react";
import type { ReactNode, RefCallback } from "react";

/** @hime5 react-ui.next-page-trigger.lookahead-margin */
const AHEAD = { rootMargin: "0px 0px 100% 0px" } as const;

/** @hime5 react-ui.next-page-trigger.additions */
const ADDITIONS = { childList: true, subtree: true } as const;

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
          const additions = new MutationObserver(() => {
            observer.unobserve(target);
            observer.observe(target);
          });
          observer.observe(target);
          additions.observe(target.parentNode ?? target, ADDITIONS);
          return () => {
            additions.disconnect();
            observer.disconnect();
          };
        },
      });
    },
    [onVisible],
  );
  return <div ref={watch} className="h-px shrink-0" />;
};
