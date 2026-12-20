---
name: write-songs
description: Use when writing, editing or fixing a .fumx song file of @r_masseater/fumx by hand, or when turning a MIDI file or an Ableton Live Set into .fumx with the fumx convert command, and the file must read without errors. Covers the order of a song file, instruments, kits and tracks with their roles, bars with meter and tempo, lines whose note values must fill each bar exactly, chords, rests, ties, tuplets, note attributes, imports between song files, the loops and functions of the language, and the Japanese messages the reader gives for a song that does not read. Not for reading a song from TypeScript code or for configuring the linter.
---

# write-songs

A `.fumx` file is a typed language with a real parser, not JSON. A song places every note by bar and note value, never by seconds, and the reader rejects the whole file when one line is wrong. Write the file, then read it back with `fumx report` until it prints JSON.

## Setup

A complete song. The parts must come in this order: `import` lines, then `song "title"`, then declarations (`instrument`, `kit`, `sample`, `bus`, `track`), then bars.

```fumx
song "two five one"

kit studio {
  kick  "kick.flac"
  snare "snare.flac" gain -3dB
}
instrument piano sample "piano.flac" root C4
instrument bass  sample "bass.flac" root C2

track drums kit studio
track lead  instrument piano role melody
track keys  instrument piano role harmony
track bass  instrument bass role bass volume -4.5dB

bar meter 4/4 tempo 120bpm section verse {
  drums: kick 1/4, snare 1/4, kick 1/4, snare 1/4
  lead:  D5 1/4, F5 1/4, A5 1/4, C6 1/4
  keys:  [D4 F4 A4 C5] 1/1
  bass:  D2 1/2, A1 1/2
}
bar {
  lead:  B4 1/2, rest 1/2
  keys:  [D4 F4 G4 B4] 1/1
  bass:  G1 1/2, D2 1/2
}
```

Check it from the project root:

```sh
vp exec fumx report song.fumx
```

A song that reads prints its keys, chords and repeated bars as JSON. A song that does not read exits non-zero and prints `path:line:column message` for each problem.

## Core Patterns

### Declare tracks with a source and a role

- `instrument <name> sample "<file>" root <pitch>` (one sample), `instrument <name> multisample { "<file>" root <pitch> ... }`, or `instrument <name> plugin <plugin> ...`.
- `kit <name> { <voice> "<file>" ... }` holds drum voices; a kit track writes voice names (`kick 1/4`), never pitches.
- `track <name> kit <kit>`, `track <name> instrument <instrument>` or `track <name> audio`.
- After the source, a track takes in this order: `into <track>`, `mono`, `role <role>`, `volume <n>dB`, `pan <n>%`, `mute`, `fx [ ... ]`, `send <bus> <n>%`.
- `role` is one of `melody`, `countermelody`, `harmony`, `bass`, `drums`, `texture`. The lint presets find parts only by role, so give every pitched track one.
- Names are lowercase words joined by hyphens (`lead`, `grand-piano`). Capitals or underscores are a syntax error.

### Write bars that add up

```fumx
bar meter 3/4 tempo 90bpm section intro mark "A" {
  lead: E5 1/4, D5 1/4, C5 1/4
  keys: [C4 E4 G4] 3/4 tie
}
bar {
  lead: D5 1/2, rest 1/4
  keys: [C4 E4 G4] 3/4
}
```

- The first bar must give both `meter` and `tempo`. Later bars keep them until a bar sets new ones. The header words come in the order `meter`, `tempo`, `section`, `mark`.
- Every line holds one track (`track: event, event, ...`) and its note values must add up to the bar exactly. Fill gaps with `rest <value>`. A track may have several lines in one bar, each of which must fill the bar.
- Note values are fractions of a whole note: `1/4` is a quarter, `3/8` a dotted quarter, `3/4` a dotted half. There is no dot syntax.
- Pitches are a letter, an optional `#`, `##`, `b` or `bb`, and an octave: `C4` is MIDI 60, `Bb3`, `F#5`. `C4+20c` adds cents.
- A chord is `[C4 E4 G4] 1/2`; the same pitch twice in one chord is an error.
- `tie` joins a note to the same pitch at the start of the next bar; the reader merges them into one note. The next bar must start with that pitch on the same track.
- `tuplet 3:2 { C4 1/8, D4 1/8, E4 1/8 }` plays three eighths in the time of two, so it counts as `1/4`.
- A tempo change: `tempo 120bpm -> 140bpm over 4bar` in the bar header, or one `tempo: 120bpm 1/2, 150bpm 1/2` line in the bar.

### Add attributes after the note value

`C4 1/4 vel 0.8 gate 50% staccato`, `lyric "la"`, `lyric _` (melisma), `bend 0ms:0st 100ms:+2st`, `nudge -5ms`, `off 0.3` (release velocity), `accent`, `legato`. `vel` lies above 0 and at most 1; `gate` above 0% and at most 100%.

### Share declarations and code between files

```fumx
import { studio, piano } from "../lib/sounds.fumx"
song "verse"
track drums kit studio
track lead  instrument piano role melody
```

The `import` line comes first, and its path is relative to the importing file. A file that only declares things needs no `song` line; a file with bars does.

### Generate bars with code

```fumx
fn walk(start: pitch, steps: number) {
  bar meter 4/4 tempo 120bpm {
    bass: each step in range(steps) { (start + step * 2st) 1/4 }
  }
}
for root in [C2, F2] {
  repeat 2 { walk(root, 4) }
}
```

`let`, `fn` with typed parameters (`number`, `pitch`, `duration`, `decibels`, `percent`, `hertz`, `time`, `semitones`, `string`, `bool`, `[type]`), `if`/`else`, `for`, `while`, `repeat`, `return`, and a computed head or value in parentheses: `(chord(C4)) 1/1 vel (loud / 10)`. Types are checked before anything runs, and evaluation stops at a step limit, so an endless loop is reported instead of hanging.

### Start from a MIDI file or a Live Set

```sh
vp exec fumx convert song.mid                 # writes song.fumx next to it
vp exec fumx convert set.als --out songs/set.fumx
```

The command writes the song, reads it back, compares every note, control and tempo event with the original, prints a JSON summary (`output`, `comparison`, `adjustments.offGrid`) and exits non-zero when anything differs. From a Live Set it reads the arrangement's MIDI clips, tempo automation, time signatures and locators; session clips, audio clips, devices and mixer settings are not converted. Converted pitched tracks have no `role` (only the drum track gets `role drums`), so add roles before linting.

Code converts in memory with `midiToFumx` from `@r_masseater/fumx/convert-midi` and `alsToFumx` from `@r_masseater/fumx/convert-als`. Each takes `{ bytes, title }` and returns an Effect of the song with `text` (the `.fumx` source) and `offGrid`; an unreadable file fails the Effect.

## Common Mistakes

### HIGH: a line that does not fill its bar

Wrong:

```fumx
bar meter 3/4 tempo 90bpm {
  lead: D5 1/2
}
```

The reader rejects the file with `lead の合計は 1/2 で、この小節の 3/4 に 1/4 足りません` (the total is 1/2; the bar needs 1/4 more). Correct: `lead: D5 1/2, rest 1/4`. Too long a line gives `… 多すぎます`.

### HIGH: meter or tempo missing from the first bar

`bar meter 3/4 { ... }` as the first bar gives `最初の小節には tempo を書きます`. Write both on the first bar.

### HIGH: writing dotted notes or capitalized names

`C3 1/2.` is a syntax error (`Expecting token of type '}' but found '.'`); write `C3 3/4`. `track Lead ...` gives `Unexpected character 'L'`; write `track lead ...`.

### MEDIUM: putting `role` after the mixer words

`track bass instrument bass volume -4dB role bass` is a syntax error (`Unexpected 'role'`); `role` comes before `volume`, `pan` and `mute`. A role outside the six names is also a syntax error.

### MEDIUM: a tie with no matching note

`tie` on the last note of a bar needs the same pitch at the start of the same track's next bar, or the reader reports `tie の続きの音が次の小節の頭にありません`.

### MEDIUM: pitches on a kit track, or voice names on an instrument track

A kit track takes only its kit's voices (`clap は kit studio にありません。あるのは kick, snare です` names the ones it has); an instrument track takes only pitches and chords.

## Completion

The task is done when `vp exec fumx report <song>.fumx` prints JSON for every changed song (it follows imports) and the keys and chords it prints match what the song intends. If it prints problems, fix them at the reported line and column, from the first one down: a syntax error early in a file can cause the later messages.

## 出典

- [the grammar](../../src/read-song/fumx.langium)
- [language tests](../../src/read-song/language.test.ts)
- [import tests](../../src/read-song/imports.test.ts)
- [the report command](../../src/song-report-command.ts)
- [the convert command](../../src/convert-command.ts)
- [the converted song writer](../../src/timeline/write.ts)
