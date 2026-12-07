import { Array as Arr, Option, String as Str, pipe } from "effect";
import { Parser } from "liquidjs";
import type { Liquid, TagToken, Template } from "liquidjs";

/** Any custom tag implementation Liquid accepts, whether a class or an options object. */
type Registered =
  Parameters<Liquid["registerTag"]> extends readonly [string, infer Tag] ? Tag : never;

/** Options-object form of a Liquid custom tag, as opposed to a tag class. */
type TagOptions = Exclude<Registered, new (...args: never) => unknown>;

/**
 * GitHub Enterprise version names, whose content the generated data leaves out because it targets
 * github.com.
 * @hime5 fu4.if-version.enterprise-versions
 */
const ENTERPRISE = new Set(["ghes", "ghae"]);

/**
 * Word that inverts a version condition in an ifversion tag.
 * @hime5 fu4.if-version.negation
 */
const NEGATION = "not";

/**
 * One branch of an ifversion block: whether it applies to github.com and the templates it renders.
 */
interface Branch {
  readonly enabled: boolean;
  readonly templates: Template[];
}

/** Tells whether one version condition, possibly negated, holds for github.com. */
const atomEnabled = (atom: string): boolean => {
  const [head, ...rest] = Str.split(Str.trim(atom), " ");
  if (head === NEGATION) {
    return !atomEnabled(Arr.join(rest, " "));
  }
  return !ENTERPRISE.has(head);
};

/**
 * Evaluates an ifversion condition with or and and for github.com, treating every non-enterprise
 * version as present.
 */
export const onDotcom = (expression: string): boolean =>
  pipe(
    Str.split(expression, " or "),
    Arr.some((alternative) => pipe(Str.split(alternative, " and "), Arr.every(atomEnabled))),
  );

/**
 * Parsed branches of each ifversion tag instance, kept outside the tag since Liquid owns its
 * fields.
 * @hime5 fu4.if-version.branches
 */
const branchesOf = new WeakMap<object, Branch[]>();

/**
 * Liquid tag that renders only the ifversion branch meant for github.com while generating data from
 * the GitHub docs.
 * @hime5 fu4.if-version.tag
 */
export const IF_VERSION = {
  parse(token, remaining): void {
    const branches: Branch[] = [];
    branchesOf.set(this, branches);
    const open = (enabled: boolean): void => {
      branches.push({ enabled, templates: [] });
    };
    open(onDotcom(token.args));
    const stream = new Parser(this.liquid).parseStream(remaining);
    stream
      .on("tag:elsif", (next: TagToken) => {
        open(onDotcom(next.args));
      })
      .on("tag:else", () => {
        open(true);
      })
      .on("tag:endif", () => {
        stream.stop();
      })
      .on("template", (template: Template) => {
        pipe(
          Arr.last(branches),
          Option.map((branch) => branch.templates.push(template)),
        );
      })
      .start();
  },
  *render(context, emitter): Generator<unknown, void, unknown> {
    const taken = pipe(
      Option.fromNullishOr(branchesOf.get(this)),
      Option.flatMap(Arr.findFirst((branch) => branch.enabled)),
    );
    if (Option.isSome(taken)) {
      yield this.liquid.renderer.renderTemplates(taken.value.templates, context, emitter);
    }
  },
} satisfies TagOptions;
