import { Array as Arr, Match, Option, pipe } from "effect";

import { fractionOf } from "#/ticks.ts";
import { isExpression } from "#generated/langium/ast.ts";
import type {
  Attribute,
  Bar,
  Binding,
  Chord,
  Each,
  Event,
  Expression,
  Head,
  Line,
  Note,
  Rest,
  Sounding,
} from "#generated/langium/ast.ts";

import type { From } from "./problem.ts";
import { pitchText } from "./values.ts";
import type { Value } from "./values.ts";

/** Expression that failed during expansion and the message explaining why. */
export interface Failure {
  readonly node: Expression;
  readonly message: string;
}

/**
 * Evaluator that bar expansion uses to compute values, bind each loop variables and report
 * failures.
 */
export interface Env {
  readonly value: From<Expression, Value>;
  readonly with: From<readonly [Binding, Value], Env>;
  readonly fail: From<Failure, void>;
}

/**
 * Pitch text written in place of a computed head that did not yield a pitch.
 * @hime5 fumx.expand.unreadable
 */
const UNREADABLE = "?";

/**
 * Turns a computed pitch into a written note, marking it unreadable when the value is not a pitch.
 */
const noteFrom: From<Head, From<Value, Note>> = (head) => (value) => {
  if (value.kind === "pitch") {
    return { ...head, $type: "Note", pitch: pitchText(value) };
  }
  return { ...head, $type: "Note", pitch: UNREADABLE };
};

/** Replaces a computed head with the note or chord its expression yields. */
const headOf: From<Env, From<Head, Head>> = (env) => (head) => {
  if (head.$type !== "Computed") {
    return head;
  }
  const value = env.value(head.value);
  if (value.kind === "list") {
    const chord: Chord = {
      ...head,
      $type: "Chord",
      notes: pipe(
        value.items,
        Arr.map((item) => noteFrom(head)(item)),
      ),
    };
    return chord;
  }
  return noteFrom(head)(value);
};

/**
 * Turns a computed duration expression into duration text, reporting a value that is not a
 * duration.
 */
const durationOf: From<Env, From<Expression, Option.Option<string>>> = (env) => (node) => {
  const value = env.value(node);
  if (value.kind === "duration") {
    return Option.some(fractionOf(value.ticks));
  }
  env.fail({ node, message: "音価になりません" });
  return Option.none();
};

/** Replaces a computed duration on a note or rest with its evaluated text. */
const withDuration =
  <Timed extends Sounding | Rest>(env: Env) =>
  (timed: Timed): Timed =>
    pipe(
      Option.fromNullishOr(timed.computedDuration),
      Option.flatMap(durationOf(env)),
      Option.match({
        onNone: () => timed,
        onSome: (duration) => ({ ...timed, duration }),
      }),
    );

/** Fills a computed velocity with its evaluated number. */
const attributeOf: From<Env, From<Attribute, Attribute>> = (env) => (attribute) => {
  if (attribute.$type !== "Velocity" || !isExpression(attribute.computed)) {
    return attribute;
  }
  const value = env.value(attribute.computed);
  if (value.kind !== "number") {
    return attribute;
  }
  return { ...attribute, value: value.value };
};

/** Resolves every computed part of a sounding event. */
const soundingOf: From<Env, From<Sounding, Sounding>> = (env) => (sounding) =>
  withDuration<Sounding>(env)({
    ...sounding,
    head: headOf(env)(sounding.head),
    attributes: pipe(
      sounding.attributes,
      Arr.map((attribute) => attributeOf(env)(attribute)),
    ),
  });

/** One environment per list element an each loop iterates, reporting a value that is not a list. */
const passesOf: From<Env, From<Each, readonly Env[]>> = (env) => (each) => {
  const items = env.value(each.items);
  if (items.kind !== "list") {
    env.fail({ node: each.items, message: "each にはリストを渡します" });
    return [];
  }
  return pipe(
    items.items,
    Arr.map((item) => env.with([each, item])),
  );
};

/** Resolves computed parts in a sequence of events and unrolls each loops. */
const eventsOf: From<Env, From<readonly Event[], Event[]>> = (env) => (events) =>
  pipe(
    events,
    Arr.flatMap((event) =>
      Match.value(event).pipe(
        Match.discriminatorsExhaustive("$type")({
          Sounding: (sounding): readonly Event[] => [soundingOf(env)(sounding)],
          Rest: (rest): readonly Event[] => [withDuration<Rest>(env)(rest)],
          Tuplet: (tuplet): readonly Event[] => [
            { ...tuplet, events: eventsOf(env)(tuplet.events) },
          ],
          Each: (each): readonly Event[] =>
            pipe(
              passesOf(env)(each),
              Arr.flatMap((inner) => eventsOf(inner)(each.events)),
            ),
        }),
      ),
    ),
  );

/** Resolves the events of a voice line, leaving other lines alone. */
const lineOf: From<Env, From<Line, Line>> = (env) => (line) => {
  if (line.$type !== "VoiceLine") {
    return line;
  }
  return { ...line, events: eventsOf(env)(line.events) };
};

/** Turns a bar with computed parts into the plain bar the reader understands. */
export const expandBar: From<Env, From<Bar, Bar>> = (env) => (bar) => ({
  ...bar,
  lines: pipe(
    bar.lines,
    Arr.map((line) => lineOf(env)(line)),
  ),
});
