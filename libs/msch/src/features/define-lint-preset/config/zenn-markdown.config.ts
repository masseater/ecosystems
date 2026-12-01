import markdown from "@textlint/textlint-plugin-markdown";
import type { TextlintPluginOptions } from "@textlint/types";
import { Array as Arr, String as Str, pipe } from "effect";

const CONTAINER_FENCE = ":::";
const LINE_BREAK = "\n";
const BLANK = " ";

type MarkdownProcessor = InstanceType<typeof markdown.Processor>;
type Processing = ReturnType<MarkdownProcessor["processor"]>;

const blankedLine = (line: string): string => {
  if (Str.startsWith(CONTAINER_FENCE)(line)) {
    return Str.repeat(line.length)(BLANK);
  }
  return line;
};

const blanked = (text: string): string =>
  pipe(text, Str.split(LINE_BREAK), Arr.map(blankedLine), Arr.join(LINE_BREAK));

class ZennMarkdownProcessor {
  private readonly markdown: MarkdownProcessor;

  public constructor(options?: TextlintPluginOptions) {
    this.markdown = new markdown.Processor(options);
  }

  public availableExtensions(): string[] {
    return this.markdown.availableExtensions();
  }

  public processor(extension: string): Processing {
    const { preProcess, postProcess } = this.markdown.processor(extension);
    return {
      preProcess: (text, filePath) => preProcess(blanked(text), filePath),
      postProcess,
    };
  }
}

export const zennMarkdown = { Processor: ZennMarkdownProcessor };
