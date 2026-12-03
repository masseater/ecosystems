import type { ReactNode } from "react";

import type { Span } from "#/features/select-range/model/range.ts";
import { Ruler } from "#/features/select-range/ui/ruler.tsx";
import { Track } from "#/features/select-range/ui/track.tsx";
import { useScrub } from "#/features/select-range/ui/use-scrub.ts";
import type { Position } from "#/shared/lib/player.ts";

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
