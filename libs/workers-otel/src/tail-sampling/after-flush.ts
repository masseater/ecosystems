import { LogLevel, Logger } from "effect";

/** @hime5 workers-otel.tail-sampling.after-flush.state */
interface FlushState {
  readonly isFlushed: () => boolean;
  readonly isWritten: () => boolean;
}

export const passOnAfterFlush = (
  { isFlushed, isWritten }: FlushState,
  buffered: Logger.Logger<unknown, void>,
  outer: ReadonlySet<Logger.Logger<unknown, unknown>>,
): Logger.Logger<unknown, void> =>
  Logger.make((entry) => {
    if (!isFlushed()) {
      buffered.log(entry);
      return;
    }
    if (isWritten() || LogLevel.isGreaterThanOrEqualTo(entry.logLevel, "Error")) {
      for (const logger of outer) {
        logger.log(entry);
      }
    }
  });
