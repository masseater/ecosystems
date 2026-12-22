# @r_masseater/dravonel

This workspace tells masseater's hooks and checks which programs a shell command line would start, so that no guard reads shell syntax itself.

- Keep `launchesIn` the only export. A new way to start a program, such as another wrapper, becomes a case behind it, with a test of a line that uses it.
- Read the syntax tree that `unbash` builds, never the text of the line.
