A team exports chat logs as `.chatlog` files, one message per line, written as `[HH:MM] speaker: message`. Write a parser for this format with `@r_masseater/injection-bisect` and a `find({ bytes, name })` that returns the injected text it found and the cleaned log.

- The region found must be exactly the injected message.
- Removing it must keep the timestamp and the speaker label of that line, and every other message.
