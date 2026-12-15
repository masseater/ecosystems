import {
  Array as Arr,
  Effect,
  Function as Fn,
  Option,
  Predicate,
  Record as Rec,
  Schema,
  String as Str,
  pipe,
} from "effect";
import { Base64Url } from "effect/encoding";
import { compile } from "tailwindcss";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  ANALYTICS_CORRECT,
  ANALYTICS_SCRIPT_ONLY,
  CHIPS_CLASS_ONLY,
  CHIPS_CORRECT,
  SCREENS_CORRECT,
  SCREENS_SPREAD,
  STAGE_CORRECT,
  STAGE_VIEWPORT_ON_STAGE,
  STAGE_WITHOUT_COUNT,
  THEME_CSS_CORRECT,
  THEME_CSS_WITHOUT_STYLES,
  THEME_CSS_WITHOUT_THEME,
  THEME_MAIN_CORRECT,
  THEME_MAIN_MEDIA_ONLY,
} from "./skill-tasks.test.fixture.ts";
import { WEB_ANALYTICS_REPORT_ORIGIN, WEB_ANALYTICS_SCRIPT_ORIGIN } from "./web-analytics.ts";

import skerm from "./skerm.css?raw";
import styles from "./styles.css?raw";
import theme from "./theme.css?raw";
import tailwind from "tailwindcss/index.css?raw";

/** @hime5 react-ui.test.skill-tasks.stylesheets */
const STYLESHEETS: Readonly<Record<string, string>> = {
  tailwindcss: tailwind,
  "tw-animate-css": "",
  "@fontsource-variable/roboto-flex/standard.css": "",
  "./view-transition.css": "",
  "@r_masseater/react-ui/styles.css": styles,
  "@r_masseater/react-ui/theme.css": theme,
  "@r_masseater/react-ui/skerm.css": skerm,
};

/** @hime5 react-ui.test.skill-tasks.candidates */
const CANDIDATES: readonly string[] = [
  "bg-primary",
  "text-primary-foreground",
  "glass-surface",
  "font-display",
  "dark:bg-input/30",
];

/** @hime5 react-ui.test.skill-tasks.expected-rules */
const EXPECTED_RULES: readonly string[] = [
  ".bg-primary",
  ".glass-surface",
  ".font-display",
  ".dark {",
  ":is(.dark *)",
];

/** @hime5 react-ui.test.skill-tasks.category-count */
const CATEGORY_COUNT = 12;

/** @hime5 react-ui.test.skill-tasks.categories */
const CATEGORIES: readonly string[] = Arr.makeBy(
  CATEGORY_COUNT,
  (index) => `category-${String(index)}`,
);

/** @hime5 react-ui.test.skill-tasks.first-current */
const FIRST_CURRENT = "category-9";

/** @hime5 react-ui.test.skill-tasks.next-current */
const NEXT_CURRENT = "category-2";

/** @hime5 react-ui.test.skill-tasks.scrolled-away */
const SCROLLED_AWAY = 500;

/** @hime5 react-ui.test.skill-tasks.revealed */
const REVEALED = 0;

/** @hime5 react-ui.test.skill-tasks.token */
const TOKEN = "0123456789abcdef0123456789abcdef";

/** @hime5 react-ui.test.skill-tasks.beacon */
const BEACON = `{"token":"${TOKEN}"}`;

/** @hime5 react-ui.test.skill-tasks.stage-name */
const STAGE_NAME = "masseater";

/** @hime5 react-ui.test.skill-tasks.stage-rect */
const STAGE_RECT = { x: 0, y: 0, width: 200, height: 100 };

/** @hime5 react-ui.test.skill-tasks.pointer */
const POINTER = { clientX: 50, clientY: 25 };

/** @hime5 react-ui.test.skill-tasks.followed */
const FOLLOWED: readonly unknown[] = [
  true,
  true,
  String(POINTER.clientX / STAGE_RECT.width),
  false,
  "0.5",
];

/** @hime5 react-ui.test.skill-tasks.rest */
const REST = 1;

/** @hime5 react-ui.test.skill-tasks.always */
const ALWAYS = "(min-width: 0px)";

/** @hime5 react-ui.test.skill-tasks.internals */
const INTERNALS = "__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE";

/** @hime5 react-ui.test.skill-tasks.dispatcher */
const DISPATCHER = "H";

/** @hime5 react-ui.test.skill-tasks.hooks */
const HOOKS = { useCallback: Fn.identity };

/** @hime5 react-ui.test.skill-tasks.event-prefix */
const EVENT_PREFIX = "on";

/** @hime5 react-ui.test.skill-tasks.skipped-props */
const SKIPPED_PROPS: readonly string[] = ["children", "ref", "key"];

/** @hime5 react-ui.test.skill-tasks.no-fields */
const NO_FIELDS: Readonly<Record<string, unknown>> = {};

/** @hime5 react-ui.test.skill-tasks.call */
type Call = (input: unknown) => unknown;

/** @hime5 react-ui.test.skill-tasks.fields */
type Fields = Readonly<Record<string, unknown>>;

/** @hime5 react-ui.test.skill-tasks.policy */
type Policy = Readonly<Record<string, readonly string[]>>;

/** @hime5 react-ui.test.skill-tasks.draw-children */
type DrawChildren = (node: unknown) => readonly Node[];

const taggedError = Schema.TaggedError;

class CssBuildError extends taggedError<CssBuildError, { readonly brand: unique symbol }>()(
  "CssBuildError",
  { message: Schema.String },
) {}

/** @hime5 react-ui.test.skill-tasks.any-fields */
const AnyFields = Schema.Record(Schema.String, Schema.Unknown);

/** @hime5 react-ui.test.skill-tasks.react-element */
const ReactElement = Schema.Struct({ type: Schema.Unknown, props: AnyFields });

/** @hime5 react-ui.test.skill-tasks.instance */
const Instance = Schema.Struct({ browser: Schema.String });

/** @hime5 react-ui.test.skill-tasks.viewport */
const Viewport = Schema.Struct({ width: Schema.Finite, height: Schema.Finite });

/** @hime5 react-ui.test.skill-tasks.browser */
const Browser = Schema.Struct({
  enabled: Schema.Boolean,
  headless: Schema.Boolean,
  instances: Schema.Array(Instance),
  viewport: Viewport,
});

/** @hime5 react-ui.test.skill-tasks.browser-config */
const BrowserConfig = Schema.Struct({
  test: Schema.Struct({ include: Schema.Array(Schema.String), browser: Browser }),
});

/** @hime5 react-ui.test.skill-tasks.beacon-attributes */
const BeaconAttributes = Schema.Struct({
  integrity: Schema.String,
  "data-cf-beacon": Schema.String,
});

/** @hime5 react-ui.test.skill-tasks.head-tag */
const HeadTag = Schema.Struct({
  tag: Schema.Literal("script"),
  injectTo: Schema.Literal("head"),
  attrs: BeaconAttributes,
});

/** @hime5 react-ui.test.skill-tasks.head-tags */
const HeadTags = Schema.Array(HeadTag);

const isCall = (value: unknown): value is Call => Predicate.isFunction(value);

const fieldsOf = (value: unknown): Fields =>
  pipe(
    Schema.decodeUnknownOption(AnyFields)(value),
    Option.getOrElse(() => NO_FIELDS),
  );

const solution = (source: string, extension: string): Effect.Effect<Fields> =>
  pipe(
    Effect.promise(() => import(`virtual:skill-task/${Base64Url.encode(source)}.${extension}`)),
    Effect.map(fieldsOf),
  );

const exported = (module: Fields, name: string): Call =>
  pipe(
    Rec.get(module, name),
    Option.filter(isCall),
    Option.getOrThrowWith(() => new Error(`${name} is not exported as a function`)),
  );

const loadReact = (): Effect.Effect<Fields> =>
  pipe(
    Effect.promise(() => import("react")),
    Effect.map(fieldsOf),
  );

const withHooks = <Rendered>(react: Fields, render: () => Rendered): Rendered => {
  pipe(
    Rec.get(react, INTERNALS),
    Option.filter(Predicate.isObject),
    Option.map((internals) => Object.assign(internals, { [DISPATCHER]: HOOKS })),
  );
  return render();
};

const textOf = (value: unknown): string =>
  pipe(
    Option.liftPredicate(
      value,
      (field) => Predicate.isString(field) || Predicate.isNumber(field) || field === true,
    ),
    Option.map(String),
    Option.getOrElse(() => ""),
  );

const listen = (element: HTMLElement, name: string, handler: Call): void => {
  element.addEventListener(Str.toLowerCase(Str.slice(EVENT_PREFIX.length)(name)), (event) => {
    handler(event);
  });
};

const applyProp = (element: HTMLElement, name: string, value: unknown): void => {
  if (Arr.contains(SKIPPED_PROPS, name) || Predicate.isUndefined(value) || value === false) {
    return;
  }
  if (name === "className") {
    element.setAttribute("class", textOf(value));
  } else if (name === "style") {
    for (const [property, styled] of Rec.toEntries(fieldsOf(value))) {
      element.style.setProperty(property, textOf(styled));
    }
  } else if (Str.startsWith(EVENT_PREFIX)(name) && isCall(value)) {
    listen(element, name, value);
  } else {
    element.setAttribute(name, textOf(value));
  }
};

const hostElement = (type: string, props: Fields, drawChildren: DrawChildren): readonly Node[] => {
  const element = document.createElement(type);
  for (const [name, value] of Rec.toEntries(props)) {
    applyProp(element, name, value);
  }
  element.append(...drawChildren(Rec.get(props, "children")));
  pipe(
    Rec.get(props, "ref"),
    Option.filter(isCall),
    Option.map((ref) => ref(element)),
  );
  return [element];
};

const draw = (react: Fields, node: unknown): readonly Node[] => {
  const drawChild = (child: unknown): readonly Node[] => draw(react, child);
  if (Option.isOption(node)) {
    return Option.match(node, { onNone: () => [], onSome: drawChild });
  }
  if (Arr.isArray(node)) {
    return pipe(node, Arr.flatMap(drawChild));
  }
  if (Predicate.isString(node) || Predicate.isNumber(node)) {
    return [document.createTextNode(String(node))];
  }
  return Option.match(Schema.decodeUnknownOption(ReactElement)(node), {
    onNone: () => [],
    onSome: ({ type, props }) => {
      if (isCall(type)) {
        return drawChild(withHooks(react, () => type(props)));
      }
      if (Predicate.isString(type)) {
        return hostElement(type, props, drawChild);
      }
      return drawChild(Rec.get(props, "children"));
    },
  });
};

const mount = (react: Fields, node: unknown): HTMLElement => {
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  root.append(...draw(react, node));
  return root;
};

const patch = (mounted: Element, next: Element): void => {
  for (const name of mounted.getAttributeNames()) {
    if (!next.hasAttribute(name)) {
      mounted.removeAttribute(name);
    }
  }
  for (const name of next.getAttributeNames()) {
    mounted.setAttribute(name, next.getAttribute(name) ?? "");
  }
  for (const [index, child] of Arr.fromIterable(next.children).entries()) {
    const own = mounted.children.item(index);
    if (own instanceof Element) {
      patch(own, child);
    }
  }
};

const firstElement = (root: ParentNode, selector: string): HTMLElement =>
  pipe(Option.fromNullishOr(root.querySelector<HTMLElement>(selector)), Option.getOrThrow);

const rerender = (react: Fields, page: HTMLElement, tree: unknown): void => {
  const next = document.createElement("div");
  next.append(...draw(react, tree));
  patch(firstElement(page, "nav"), firstElement(next, "nav"));
};

const revealsCurrent = (source: string): Effect.Effect<boolean> =>
  Effect.gen(function* body() {
    const react = yield* loadReact();
    const module = yield* solution(source, "tsx");
    const chips = exported(module, "CategoryChips");
    const page = mount(
      react,
      withHooks(react, () => chips({ categories: CATEGORIES, current: FIRST_CURRENT })),
    );
    const scroller = firstElement(page, "ul");
    scroller.scrollLeft = SCROLLED_AWAY;
    rerender(
      react,
      page,
      withHooks(react, () => chips({ categories: CATEGORIES, current: NEXT_CURRENT })),
    );
    yield* Effect.sleep("1 millis");
    return scroller.scrollLeft === REVEALED;
  });

const loadStylesheet = (
  id: string,
): Promise<Readonly<{ path: string; base: string; content: string }>> =>
  Option.match(Rec.get(STYLESHEETS, id), {
    onNone: () => Promise.reject(CssBuildError.make({ message: `No stylesheet ${id}` })),
    onSome: (content) => Promise.resolve({ path: id, base: "", content }),
  });

const missingRules = (css: string): Effect.Effect<readonly string[], CssBuildError> =>
  pipe(
    Effect.tryPromise({
      try: () => compile(css, { loadStylesheet }),
      catch: (cause) => CssBuildError.make({ message: String(cause) }),
    }),
    Effect.map((compiler) => {
      const built = compiler.build([...CANDIDATES]);
      return pipe(
        EXPECTED_RULES,
        Arr.filter((rule) => !Str.includes(rule)(built)),
      );
    }),
  );

const turnLight = (query: MediaQueryList): void => {
  vi.spyOn(query, "matches", "get").mockReturnValue(false);
  query.dispatchEvent(new Event("change"));
};

const darkMode = (source: string): Effect.Effect<readonly boolean[]> =>
  Effect.gen(function* body() {
    const query = globalThis.matchMedia(ALWAYS);
    vi.spyOn(globalThis, "matchMedia").mockReturnValue(query);
    document.documentElement.className = "";
    yield* solution(source, "ts");
    const dark = document.documentElement.classList.contains("dark");
    turnLight(query);
    const light = !document.documentElement.classList.contains("dark");
    vi.restoreAllMocks();
    return [dark, light];
  });

const browserOf = (source: string): Effect.Effect<Option.Option<typeof BrowserConfig.Type>> =>
  pipe(
    solution(source, "ts"),
    Effect.map((module) =>
      pipe(Rec.get(module, "default"), Option.flatMap(Schema.decodeUnknownOption(BrowserConfig))),
    ),
  );

const htmlTags = (plugin: Call, token: unknown): Option.Option<typeof HeadTags.Type> =>
  pipe(
    fieldsOf(plugin(token)),
    Rec.get("transformIndexHtml"),
    Option.filter(isCall),
    Option.flatMap((transform) => Schema.decodeUnknownOption(HeadTags)(transform(token))),
  );

const directiveOf = (directive: string): readonly (readonly [string, readonly string[]])[] => {
  const words = pipe(Str.trim(directive), Str.split(" "), Arr.filter(Str.isNonEmpty));
  return pipe(
    Arr.head(words),
    Option.map((name) => [name, Arr.drop(words, REST)] as const),
    Option.toArray,
  );
};

const directives = (policy: string): Policy =>
  Rec.fromEntries(pipe(Str.split(policy, ";"), Arr.flatMap(directiveOf)));

const allows = (policy: Policy, directive: string, origin: string): boolean =>
  pipe(
    Rec.get(policy, directive),
    Option.exists((sources) => Arr.contains(sources, origin)),
  );

const beaconTokens = (plugin: Call, token: unknown): Option.Option<readonly string[]> =>
  pipe(htmlTags(plugin, token), Option.map(Arr.map(({ attrs }) => attrs["data-cf-beacon"])));

const analytics = (source: string): Effect.Effect<readonly unknown[]> =>
  pipe(
    solution(source, "ts"),
    Effect.map((module) => {
      const plugin = exported(module, "webAnalytics");
      const policy = pipe(
        Rec.get(module, "contentSecurityPolicy"),
        Option.filter(Predicate.isString),
        Option.getOrElse(() => ""),
      );
      return [
        beaconTokens(plugin, TOKEN),
        beaconTokens(plugin, Option.getOrUndefined(Option.none<string>())),
        allows(directives(policy), "script-src", WEB_ANALYTICS_SCRIPT_ORIGIN),
        allows(directives(policy), "connect-src", WEB_ANALYTICS_REPORT_ORIGIN),
      ];
    }),
  );

const countedLetter = (letter: HTMLElement, index: number): boolean =>
  letter.style.getPropertyValue("--i") === String(index) &&
  pipe(
    Option.fromNullishOr(letter.closest<HTMLElement>(".stage-title")),
    Option.exists((title) => title.style.getPropertyValue("--n") === String(STAGE_NAME.length)),
  );

const counted = (root: HTMLElement): boolean => {
  const letters = Arr.fromIterable(root.querySelectorAll<HTMLElement>(".stage-letter"));
  return letters.length === STAGE_NAME.length && pipe(letters, Arr.every(countedLetter));
};

const pointerState = (stage: HTMLElement): readonly unknown[] => [
  Predicate.isString(stage.dataset["pointer"]),
  stage.style.getPropertyValue("--mx"),
];

const movePointer = (stage: HTMLElement): readonly unknown[] => {
  vi.spyOn(stage, "getBoundingClientRect").mockReturnValue(DOMRect.fromRect(STAGE_RECT));
  stage.dispatchEvent(new PointerEvent("pointermove", POINTER));
  const moved = pointerState(stage);
  stage.dispatchEvent(new PointerEvent("pointerleave"));
  const released = pointerState(stage);
  vi.restoreAllMocks();
  return [...moved, ...released];
};

const stageFollows = (source: string): Effect.Effect<readonly unknown[]> =>
  Effect.gen(function* body() {
    const react = yield* loadReact();
    const module = yield* solution(source, "tsx");
    const hero = exported(module, "Hero");
    const page = mount(
      react,
      withHooks(react, () => hero({ name: STAGE_NAME })),
    );
    return [counted(page), ...movePointer(firstElement(page, ".stage"))];
  });

const expectOutcome = <Outcome, Failure>(
  check: Effect.Effect<Outcome, Failure>,
  expected: unknown,
): Promise<void> =>
  Effect.runPromise(
    pipe(
      check,
      Effect.flatMap((outcome) =>
        Effect.sync(() => {
          expect(outcome).toStrictEqual(expected);
        }),
      ),
    ),
  );

describe("skill task: add-scroll-chip-row", () => {
  it("scrolls to the chip that aria-current marks after the current category changes", () =>
    expectOutcome(revealsCurrent(CHIPS_CORRECT), true));

  it("stays scrolled away when only a class marks the current chip", () =>
    expectOutcome(revealsCurrent(CHIPS_CLASS_ONLY), false));
});

describe("skill task: apply-shared-theme", () => {
  it("builds the component colors, the shared utilities and the class-based dark variant", () =>
    expectOutcome(missingRules(THEME_CSS_CORRECT), []));

  it("misses the shared utilities with plain Tailwind and theme.css", () =>
    expectOutcome(missingRules(THEME_CSS_WITHOUT_STYLES), [".glass-surface", ".font-display"]));

  it("fails to build styles.css without theme.css", () =>
    expectOutcome(
      pipe(
        missingRules(THEME_CSS_WITHOUT_THEME),
        Effect.flip,
        Effect.map(({ message }) =>
          Str.includes("Cannot apply unknown utility class `bg-background/35`")(message),
        ),
      ),
      true,
    ));

  it("puts .dark on the root element while the system is dark and removes it after", () =>
    expectOutcome(darkMode(THEME_MAIN_CORRECT), [true, true]));

  it("never sets .dark when the entry leaves dark mode to the media query", () =>
    expectOutcome(darkMode(THEME_MAIN_MEDIA_ONLY), [false, true]));
});

describe("skill task: set-up-screenshot-tests", () => {
  it("keeps the headless Chromium browser and the viewport next to the include", () =>
    expectOutcome(
      browserOf(SCREENS_CORRECT),
      Option.some({
        test: {
          include: ["src/**/*.screen.test.tsx"],
          browser: {
            enabled: true,
            headless: true,
            instances: [{ browser: "chromium" }],
            viewport: { width: 800, height: 600 },
          },
        },
      }),
    ));

  it("loses the browser settings when the config is spread", () =>
    expectOutcome(browserOf(SCREENS_SPREAD), Option.none()));
});

describe("skill task: add-web-analytics", () => {
  it("adds the beacon only with a token and lets it load and report", () =>
    expectOutcome(analytics(ANALYTICS_CORRECT), [
      Option.some([BEACON]),
      Option.some([]),
      true,
      true,
    ]));

  it("blocks the reports when connect-src lacks the report origin", () =>
    expectOutcome(analytics(ANALYTICS_SCRIPT_ONLY), [
      Option.some([BEACON]),
      Option.some([]),
      true,
      false,
    ]));
});

describe("skill task: build-pointer-stage", () => {
  it("counts the letters and moves the stage with the pointer", () =>
    expectOutcome(stageFollows(STAGE_CORRECT), FOLLOWED));

  it("leaves the letters uncounted without --n", () =>
    expectOutcome(stageFollows(STAGE_WITHOUT_COUNT), [false, ...Arr.drop(FOLLOWED, REST)]));

  it("writes nothing when the viewport handlers sit on a stage without layers", () =>
    expectOutcome(stageFollows(STAGE_VIEWPORT_ON_STAGE), [true, false, "", false, ""]));
});
