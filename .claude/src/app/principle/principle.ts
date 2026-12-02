import { Array as Arr, Option, Schema, String as Str, pipe } from "effect";

export const PRINCIPLE_FILE = "PRINCIPLE.md";

const ENTRY_COMMANDS = ["/do-principle", "/mstyle-principles:do-principle"];

const PARENT_SEGMENT = "..";

export const DENY_REASON = `ライブラリの原則（${PRINCIPLE_FILE}）は持ち主だけが変える。持ち主が /do-principle で始めたセッションの外では、追加・編集・削除できない。原則と食い違う事実に気づいたら、lessons プラグインに記録する。`;

const FILE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);

const PRINCIPLE_IN_COMMAND = /(?:^|[\s/"'=])PRINCIPLE\.md\b/u;

const SHELL_WRITE =
  /(?:^|[\s;&|(`])(?:rm|mv|cp|tee|ln|truncate|dd|install|unlink|python3?|node|perl|ruby|bun|deno)\s|(?:^|[\s;&|(`])sed\s+(?:[^|;&]*\s)?-[a-zA-Z]*i|\bgit\s+(?:mv|rm|checkout|restore|apply|am|cherry-pick|revert|reset|stash)\b|>/u;

const BODY_PATTERNS = [
  /<message\b[^>]*\bfrom="human"[^>]*\btrust="principal"[^>]*>(?<body>[\s\S]*?)<\/message>/gu,
  /<cited\b[^>]*\bauthor="user"[^>]*>(?<body>[\s\S]*?)<\/cited>/gu,
  /<command-name>(?<body>[^<]*)<\/command-name>/gu,
];

const TextBlock = Schema.Struct({ type: Schema.Literal("text"), text: Schema.String });

const Blocks = Schema.Array(Schema.Unknown);

const Content = Schema.Union([Schema.String, Blocks]);

const UserEntry = Schema.fromJsonString(
  Schema.Struct({
    type: Schema.Literal("user"),
    message: Schema.Struct({ content: Content }),
  }),
);

const decodeUserEntry = Schema.decodeUnknownOption(UserEntry);

const isTextBlock = Schema.is(TextBlock);

export interface ToolCall {
  readonly toolName: string;
  readonly filePath: string;
  readonly command: string;
}

const segmentsOf = (filePath: string): string[] => Str.split(/[\\/]/u)(filePath);

const isPrinciplePath = (filePath: string): boolean =>
  pipe(segmentsOf(filePath), Arr.last, Option.contains(PRINCIPLE_FILE));

export const touchesPrinciple = (call: ToolCall): boolean => {
  if (FILE_TOOLS.has(call.toolName)) {
    return isPrinciplePath(call.filePath);
  }
  return (
    call.toolName === "Bash" &&
    PRINCIPLE_IN_COMMAND.test(call.command) &&
    SHELL_WRITE.test(call.command)
  );
};

const startsWithEntry = (text: string): boolean =>
  pipe(
    ENTRY_COMMANDS,
    Arr.some((command) => Str.startsWith(command)(Str.trimStart(text))),
  );

const textsOf = (content: string | readonly unknown[]): readonly string[] => {
  if (Str.isString(content)) {
    return [content];
  }
  return pipe(
    content,
    Arr.filter(isTextBlock),
    Arr.map((block) => block.text),
  );
};

const promptsOf = (line: string): readonly string[] =>
  pipe(
    decodeUserEntry(line),
    Option.map((entry) => textsOf(entry.message.content)),
    Option.getOrElse(Arr.empty),
  );

const bodiesOf = (prompt: string): readonly string[] =>
  pipe(
    BODY_PATTERNS,
    Arr.flatMap((pattern) => Arr.fromIterable(Str.matchAll(pattern)(prompt))),
    Arr.flatMap((match) =>
      pipe(
        Option.fromUndefinedOr(match.groups),
        Option.flatMap((groups) => Option.fromUndefinedOr(groups["body"])),
        Option.toArray,
      ),
    ),
  );

const opensSession = (prompt: string): boolean =>
  startsWithEntry(prompt) || pipe(bodiesOf(prompt), Arr.some(startsWithEntry));

export const inPrincipleSession = (transcript: string): boolean =>
  pipe(Str.split("\n")(transcript), Arr.flatMap(promptsOf), Arr.some(opensSession));

export const directoriesAbove = (relativePath: string): readonly (readonly string[])[] => {
  const segments = segmentsOf(relativePath);
  if (Arr.contains(segments, PARENT_SEGMENT) || isPrinciplePath(relativePath)) {
    return [];
  }
  return pipe(
    Arr.init(segments),
    Option.map((dirs) => Arr.scan(dirs, Arr.empty<string>(), (prefix, dir) => [...prefix, dir])),
    Option.getOrElse(Arr.empty),
    Arr.reverse,
  );
};

export const instruction = (principle: string): string =>
  `このファイルのライブラリには原則 ${principle} がある。このライブラリを読み進めたり変えたりする前に、Read で読む。`;
