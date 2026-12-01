import { Array as Arr, Option, String as Str, pipe } from "effect";

const SKILLS_START = "<!-- skills:generated -->";
const SKILLS_END = "<!-- /skills:generated -->";
const FIRST = 1;
const START = 0;

export const SKILLS_BLOCK_MARKERS = `${SKILLS_START} and ${SKILLS_END}`;

export const insideSkillsBlock = (lines: readonly string[]): readonly boolean[] =>
  pipe(
    Arr.scan(lines, false, (open, line) => {
      const opened = open || Str.includes(SKILLS_START)(line);
      return opened && !Str.includes(SKILLS_END)(line);
    }),
    Arr.drop(FIRST),
    Arr.zipWith(lines, (open, line) => open || Str.includes(SKILLS_END)(line)),
  );

export const withSkillsBlock = ({
  readme,
  table,
  heading,
}: Readonly<{ readme: string; table: string; heading: string }>): string => {
  const block = `${SKILLS_START}\n\n${table}\n\n${SKILLS_END}`;
  const start = Str.indexOf(SKILLS_START)(readme);
  const end = Str.indexOf(SKILLS_END)(readme);
  return pipe(
    Option.all([start, end]),
    Option.filter(([from, to]) => to > from),
    Option.match({
      onNone: () => `${Str.trimEnd(readme)}\n\n${heading}\n\n${block}\n`,
      onSome: ([from, to]) =>
        `${Str.slice(START, from)(readme)}${block}${Str.slice(to + SKILLS_END.length)(readme)}`,
    }),
  );
};
