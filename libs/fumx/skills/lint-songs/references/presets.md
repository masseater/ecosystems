# Preset rules

Every preset function returns a lint config with its plugin and every rule at `warn`. Import them from `@r_masseater/fumx/presets`. Each rule id is `plugin/rule`; use exactly these ids in `rules` and in `fumx-ignore` comments.

## pop({ ranges, maxLeap, breathSeconds })

| Rule              | Reads roles                                   | Finds                                                                                                                       | Options                                                                                      |
| ----------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `pop/out-of-key`  | all pitched; chords from `bass` and `harmony` | a note outside the key the surrounding notes imply and outside the chord under it; short stepwise passing notes are allowed | none                                                                                         |
| `pop/part-range`  | track name, then role                         | a note outside the track's range                                                                                            | `ranges` (from `pop({ ranges })`), defaults `melody` and `countermelody` C3–C6, `bass` E1–C4 |
| `pop/melody-leap` | `melody`, `countermelody`                     | a leap wider than `max` semitones                                                                                           | `max` (from `maxLeap`), default 12                                                           |
| `pop/breath`      | `melody`, `countermelody`                     | a sung phrase longer than `seconds` without a rest of at least `rest` seconds                                               | `seconds` (from `breathSeconds`), default 8; `rest`, default 0.15                            |

## harmony()

| Rule                         | Reads roles               | Finds                                                                                           | Options             |
| ---------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------- | ------------------- |
| `harmony/semitone-clash`     | all pitched               | two parts a minor 2nd or minor 9th apart, except the flat 9th of a dominant over its bass       | none                |
| `harmony/low-interval-limit` | all pitched               | a close interval below the pitch where it turns muddy                                           | none                |
| `harmony/crowded-low-mids`   | all pitched except `bass` | more than `max` notes at once between A2 and B3                                                 | `max`, default 3    |
| `harmony/chord-above-melody` | `melody`, `harmony`       | a `harmony` note above the melody note sounding with it, or at most `within` semitones below it | `within`, default 0 |
| `harmony/voice-jump`         | `harmony`                 | chord voices that leap more than `max` semitones into the next chord                            | `max`, default 4    |

## classical()

| Rule                              | Reads roles                                | Finds                                                            |
| --------------------------------- | ------------------------------------------ | ---------------------------------------------------------------- |
| `classical/parallel-perfects`     | `melody` or `countermelody` against `bass` | parallel fifths and octaves between the outer voices             |
| `classical/unresolved-dissonance` | `melody`, `countermelody`                  | a dissonant melody note on a strong beat that does not step down |

## progressions()

`progressions/named` reports where a well-known progression starts: 丸サ進行 (IVM7 III7 VIm7), 王道進行 (IV V IIIm VIm), 小室進行 (VIm IV V I), カノン進行, ii–V–I and the Andalusian cadence. It is informational; `PROGRESSIONS` lists the degrees.

## bach()

`bach/rare-transition` reports a chord change that Bach rarely makes in his 370 chorales and names the chords he usually picks next. Options: `share` (the least share of transitions that counts as usual, default 0.03) and `seen` (how many times the preceding chords must occur in the table before the change is judged, default 8).

## recommended(popOptions)

`pop(popOptions)` and `harmony()` together. Pass the same options as `pop`.
