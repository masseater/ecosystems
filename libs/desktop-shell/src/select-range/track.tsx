import type { ReactNode } from "react";

import type { Position } from "#/player.ts";
import { HEAD, PLAY_LANE, WHOLE_LANE } from "#/select-range/lanes.ts";
import { RangeLayer } from "#/select-range/range-layer.tsx";
import type { Span } from "#/select-range/range.ts";
import { SpanRect } from "#/select-range/span-rect.tsx";
import { SpansLayer } from "#/select-range/spans-layer.tsx";

/**
 * Beginning of the song, where the full-length lane starts.
 * @hime5 desktop-shell.track.start
 */
const START = 0;

/** Timeline bar showing the song length, marked spans, the selected range and the playhead. */
export const Track = ({
  position,
  spans,
}: Readonly<{ position: Position; spans: readonly Span[] }>): ReactNode => (
  <svg className="size-full overflow-visible" aria-hidden>
    <SpanRect
      from={START}
      to={position.duration}
      duration={position.duration}
      lane={PLAY_LANE}
      className="fill-muted"
    />
    <SpansLayer spans={spans} duration={position.duration} />
    <RangeLayer duration={position.duration} />
    <SpanRect
      from={position.current}
      to={position.current + HEAD}
      duration={position.duration}
      lane={WHOLE_LANE}
      className="fill-foreground"
    />
  </svg>
);
