import type { ReactNode } from "react";

import type { Position } from "#/player.ts";
import type { Span } from "#/select-range/range.ts";
import { Ruler } from "#/select-range/ruler.tsx";
import { Track } from "#/select-range/track.tsx";
import { useScrub } from "#/select-range/use-scrub.ts";

export const Timeline = ({
  position,
  spans,
  seek,
}: Readonly<{
  position: Position;
  spans: readonly Span[];
  seek: (seconds: number) => void;
}>): ReactNode => {
  const attach = useScrub({ duration: position.duration, seek });
  return (
    <div className="grid gap-1">
      <div ref={attach} className="h-16 cursor-crosshair touch-pan-y select-none">
        <Track position={position} spans={spans} />
      </div>
      <Ruler duration={position.duration} />
    </div>
  );
};
