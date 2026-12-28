Write `lintFindings(script)`, which runs `node -e <script>` and returns `{ clean, report }`. The script prints its findings and exits with 1 when it finds any.

## Fixture

A script that prints `a.ts:1 unused variable` and exits with 1, and one that exits with 0.
