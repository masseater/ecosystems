import { Array as Arr, Option, String as Str, pipe } from "effect";

export const PRINCIPLE_FILE = "PRINCIPLE.md";

const ENTRY_COMMANDS = ["/do-principle", "/mstyle-principles:do-principle"];

export const DENY_REASON = `ライブラリの原則（${PRINCIPLE_FILE}）は持ち主だけが変える。持ち主が /do-principle で始めたセッションの外では、追加・編集・削除できない。原則と食い違う事実に気づいたら、lessons プラグインに記録する。`;

const FILE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);

const PRINCIPLE_IN_COMMAND = /(?:^|[\s/"'=])PRINCIPLE\.md\b/u;

const SHELL_WRITE =
  /(?:^|[\s;&|(`])(?:rm|mv|cp|tee|ln|truncate|dd|install|unlink|python3?|node|perl|ruby|bun|deno)\s|(?:^|[\s;&|(`])sed\s+(?:[^|;&]*\s)?-[a-zA-Z]*i|\bgit\s+(?:mv|rm|checkout|restore|apply|am|cherry-pick|revert|reset|stash)\b|>/u;

const OWNER_MESSAGE =
  /<message\b[^>]*\bfrom="human"[^>]*\btrust="principal"[^>]*>([\s\S]*?)<\/message>|<cited\b[^>]*\bauthor="user"[^>]*>([\s\S]*?)<\/cited>/gu;

const COMMAND_NAME = /<command-name>([^<]*)<\/command-name>/gu;

export interface ToolCall {
  readonly toolName: string;
  readonly filePath: string;
  readonly command: string;
}

const isPrinciplePath = (filePath: string): boolean =>
  pipe(Str.split(/[\\/]/u)(filePath), Arr.last, Option.contains(PRINCIPLE_FILE));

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
  Arr.some(ENTRY_COMMANDS, (command) => Str.startsWith(command)(Str.trimStart(text)));

const promptsOf = (line: string): readonly string[] => {
  const entry: unknown = Option.getOrUndefined(Option.liftThrowable(JSON.parse)(line));
  if (typeof entry !== "object" || entry === null || !("type" in entry) || entry.type !== "user") {
    return [];
  }
  const message = "message" in entry ? entry.message : undefined;
  const content =
    typeof message === "object" && message !== null && "content" in message
      ? message.content
      : undefined;
  if (typeof content === "string") {
    return [content];
  }
  return pipe(
    Array.isArray(content) ? content : [],
    Arr.flatMap((block: unknown) =>
      typeof block === "object" &&
      block !== null &&
      "type" in block &&
      block.type === "text" &&
      "text" in block &&
      typeof block.text === "string"
        ? [block.text]
        : [],
    ),
  );
};

const opensSession = (prompt: string): boolean =>
  startsWithEntry(prompt) ||
  Arr.some([...prompt.matchAll(COMMAND_NAME)], (match) => startsWithEntry(match[1] ?? "")) ||
  Arr.some([...prompt.matchAll(OWNER_MESSAGE)], (match) =>
    startsWithEntry(match[1] ?? match[2] ?? ""),
  );

export const inPrincipleSession = (transcript: string): boolean =>
  pipe(
    Str.split("\n")(transcript),
    Arr.flatMap((line) => promptsOf(line)),
    Arr.some((prompt) => opensSession(prompt)),
  );

export const candidatesOf = (
  root: string,
  filePath: string,
  join: (...segments: readonly string[]) => string,
  relative: (from: string, to: string) => string,
): readonly string[] => {
  const segments = Str.split(/[\\/]/u)(relative(root, filePath));
  if (Arr.isReadonlyArrayEmpty(segments) || segments[0] === ".." || isPrinciplePath(filePath)) {
    return [];
  }
  return pipe(
    Arr.range(0, segments.length - 1),
    Arr.reverse,
    Arr.map((depth) => join(root, ...Arr.take(segments, depth), PRINCIPLE_FILE)),
  );
};

export const instruction = (principle: string): string =>
  `このファイルのライブラリには原則 ${principle} がある。このライブラリを読み進めたり変えたりする前に、Read で読む。`;
