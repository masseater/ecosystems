# @r_masseater/song-format

This workspace holds the tooling for the song file format `.fumx`. `.fumx` is a typed general-purpose language and will also be the save format of a future DAW. TypeScript reads a compiled song as a value with `import { song } from "./song.fumx"`.

The grammar and the reader that turns `.fumx` into a song value are in `src/features/read-song` and `src/entities/song`, published as the root export. This workspace also builds TypeScript imports, the language server, the song report and MIDI conversion on top of it. Key, chord and repeat analysis is the `@r_masseater/song-format/analysis` export.

The grammar is in `src/features/read-song/model/fumx.langium`. After changing it, run `vp run grammar` to regenerate the parser in `generated/langium`.

`song-report <file>` prints, as JSON, the keys, chords and repeated bars derived from a song file. An AI that cannot listen to the song reads this output to check what it wrote.

`midi-to-fumx <file>` converts a Standard MIDI File to `.fumx`. It reads the written `.fumx` back, compares it with the events of the original MIDI, and fails if even one differs.

`als-to-fumx <file>` converts the arrangement of an Ableton Live Set (Live 8 to 12) to `.fumx`: MIDI clips with their loops and start markers, tempo automation with ramps, time signatures and locators. Session clips, audio clips, devices and mixer settings are not converted yet. It reads the written `.fumx` back and fails if a note, tempo change or locator differs.

The `als-to-fumx` fixtures in `src/features/convert-als/model/fixtures/` come from [als-parser](https://github.com/live-daw-tools/als-parser) at `94fe482d66e9492f840fc59cc95f9a82a8c2ab35` (MIT; `live11-template.als` is its `Test Project.als`, with empty tracks the tests fill) and [dawtool](https://github.com/offlinemark/dawtool) at `44f3e19ffc686477051e2d8a9049a838018d6256` (BSD 3-Clause), each with its `LICENSE`. None of them holds music.

`dawtool/cases.json` lists what each test in dawtool's `tests/test_ableton.py` expects: the file, `theoretical`, the tempo points `[beat, bpm]`, the markers `[seconds, name]` and `unreadable`.
A `.fumx` file is a typed language with a real parser, never bare JSON, and `fumx` is a coined word on purpose. Place everything by bar order and note values, never by absolute time, and derive keys and chords from the notes instead of writing them. Break samples, audio edits and effects belong to the score too. The language has `import` and is general-purpose, so every editor or DAW that evaluates it caps the number of steps. Converters lose nothing: extend the language instead of dropping what a source file holds.
