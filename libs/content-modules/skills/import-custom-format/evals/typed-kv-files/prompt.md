Write `kvFormat` for a `.kv` format (one `key=value` per line), so that importing a file gives an object, its declaration names every key, and a line without `=` is reported at its place.

## Fixture

A file with the lines `say"hi=hello` and `plain=two`, which the check writes into a temporary directory.
