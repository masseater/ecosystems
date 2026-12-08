import { Array as Arr, Option, String as Str, pipe } from "effect";
import { DefaultLexerErrorMessageProvider, LangiumParserErrorMessageProvider } from "langium";
import type { LangiumCoreServices, Module, PartialLangiumCoreServices } from "langium";

/**
 * Short message for a syntax error naming the token that was not expected, or the end of the file.
 */
const unexpected = (actual: readonly Readonly<{ image: string }>[]): string =>
  pipe(
    Arr.head(actual),
    Option.map((token) => token.image),
    Option.filter(Str.isNonEmpty),
    Option.match({
      onNone: () => "Unexpected end of file.",
      onSome: (image) => `Unexpected \`${image}\`.`,
    }),
  );

/**
 * Langium module that replaces the default parser and lexer error messages with short ones naming
 * the unexpected token or character.
 * @hime5 fumx.syntax-messages.syntax-messages-module
 */
export const SyntaxMessagesModule: Module<LangiumCoreServices, PartialLangiumCoreServices> = {
  parser: {
    ParserErrorMessageProvider: () => {
      const langium = new LangiumParserErrorMessageProvider();
      return {
        buildMismatchTokenMessage: (options) => langium.buildMismatchTokenMessage(options),
        buildNotAllInputParsedMessage: (options) => langium.buildNotAllInputParsedMessage(options),
        buildNoViableAltMessage: ({ actual }) => unexpected(actual),
        buildEarlyExitMessage: ({ actual }) => unexpected(actual),
      };
    },
    LexerErrorMessageProvider: () => {
      const langium = new DefaultLexerErrorMessageProvider();
      return {
        buildUnexpectedCharactersMessage: (fullText, startOffset, length) =>
          `Unexpected character \`${Str.slice(startOffset, startOffset + length)(fullText)}\`.`,
        buildUnableToPopLexerModeMessage: (token) =>
          langium.buildUnableToPopLexerModeMessage(token),
      };
    },
  },
};
