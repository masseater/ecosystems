import { Schema } from "effect";

/** @hime5 tako.vocabulary.kinds */
const KINDS = ["person", "system", "data", "amount", "condition", "outside"] as const;

const KindSchema = Schema.Literals(KINDS);

/** @hime5 tako.vocabulary.text */
const Text = Schema.NonEmptyString;

const optional = Schema.optionalKey;

/** @hime5 tako.vocabulary.fraction */
const Fraction = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }));

/** @hime5 tako.vocabulary.zero */
const ZERO = 0;

/** @hime5 tako.vocabulary.count-schema */
const Count = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(ZERO));

/** @hime5 tako.vocabulary.positive-schema */
const Positive = Schema.Finite.check(Schema.isGreaterThan(ZERO));

/** @hime5 tako.vocabulary.node-fields */
const nodeFields = {
  kind: KindSchema,
  body: Text,
  icon: optional(Text),
};

/** @hime5 tako.vocabulary.node */
const NodeSchema = Schema.Struct(nodeFields);

/** @hime5 tako.vocabulary.noted-node */
const NotedNodeSchema = Schema.Struct({ ...nodeFields, note: optional(Text) });

/** @hime5 tako.vocabulary.hero */
const HeroSchema = Schema.Struct({ big: Text, caption: Text });

/** @hime5 tako.vocabulary.branch */
export interface TreeNode extends Schema.Schema.Type<typeof NodeSchema> {
  readonly children?: readonly TreeNode[];
}

const TreeSchema: Schema.Codec<TreeNode> = Schema.Struct({
  ...nodeFields,
  children: optional(
    Schema.suspend((): Schema.Codec<readonly TreeNode[]> => Schema.Array(TreeSchema)),
  ),
});

/** @hime5 tako.vocabulary.axis */
const AxisSchema = Schema.Struct({ name: Text, low: Text, high: Text });

/** @hime5 tako.vocabulary.series */
const SeriesSchema = Schema.Struct({ name: Text, values: Schema.NonEmptyArray(Schema.Finite) });

/** @hime5 tako.vocabulary.shares */
const SharesSchema = Schema.Struct({ name: Text, values: Schema.NonEmptyArray(Count) });

/** @hime5 tako.vocabulary.shape-picture */
const ShapeSchema = Schema.Struct({
  kind: KindSchema,
  width: Positive,
  height: Positive,
});

/** @hime5 tako.vocabulary.image-picture */
const ImageSchema = Schema.Struct({ image: Text, width: Positive });

/** @hime5 tako.vocabulary.flag-schema */
const flag = optional(Schema.Boolean);

/** @hime5 tako.vocabulary.label-schema */
const label = optional(Text);

/** @hime5 tako.vocabulary.amount-schema */
const amount = optional(Positive);

/** @hime5 tako.vocabulary.whole-schema */
const whole = optional(Schema.Int);

/** @hime5 tako.vocabulary.group-schema */
const group = optional(Schema.Int.check(Schema.isGreaterThan(ZERO)));

/** @hime5 tako.vocabulary.any-text-schema */
const anyText = optional(Schema.String);

const kind = optional(KindSchema);

/** @hime5 tako.vocabulary.nodes-schema */
const nodes = Schema.NonEmptyArray(NodeSchema);

/** @hime5 tako.vocabulary.some-text-schema */
const someText = Schema.NonEmptyArray(Text);

/** @hime5 tako.vocabulary.flow-hero-schema */
const flowHero = Schema.Struct({ big: Text, caption: Text, to: whole });

/** @hime5 tako.vocabulary.event-schema */
const event = Schema.Struct({ ...nodeFields, when: Text, note: label });

/** @hime5 tako.vocabulary.map-node-schema */
const mapNode = Schema.Struct({ ...nodeFields, id: Text });

/** @hime5 tako.vocabulary.link-schema */
const link = Schema.Struct({ from: Text, to: Text, label, condition: flag });

/** @hime5 tako.vocabulary.row-schema */
const row = Schema.Struct({ label: Text, value: Count });

/** @hime5 tako.vocabulary.point-schema */
const point = Schema.Struct({ x: Fraction, y: Fraction, label: Text, kind, hero: flag });

/** @hime5 tako.vocabulary.note-schema */
const note = Schema.Struct({
  side: Schema.Literals(["left", "right"]),
  x: Fraction,
  y: Fraction,
  name: Text,
  note: label,
});

/** @hime5 tako.vocabulary.picture-schema */
const picture = Schema.Union([ShapeSchema, ImageSchema]);

/** @hime5 tako.vocabulary.limit-schema */
const limit = Schema.Struct({ value: Count, label: Text });

/** @hime5 tako.vocabulary.series-schema */
const series = Schema.NonEmptyArray(SeriesSchema);

/** @hime5 tako.vocabulary.place-schema */
const place = Schema.Struct({ name: Text, kind });

/** @hime5 tako.vocabulary.movement-schema */
const movement = Schema.Struct({ from: Text, to: Text, value: Positive });

/** @hime5 tako.vocabulary.parts */
export const partSchemas = {
  flow: Schema.TaggedStruct("flow", {
    nodes: Schema.NonEmptyArray(NotedNodeSchema),
    hero: optional(flowHero),
  }),
  cycle: Schema.TaggedStruct("cycle", { nodes, hero: optional(HeroSchema) }),
  tree: Schema.TaggedStruct("tree", { root: TreeSchema }),
  timeline: Schema.TaggedStruct("timeline", { events: Schema.NonEmptyArray(event) }),
  nested: Schema.TaggedStruct("nested", { root: TreeSchema }),
  fork: Schema.TaggedStruct("fork", {
    before: optional(NodeSchema.pipe(Schema.Array)),
    decide: NodeSchema,
    yes: nodes,
    no: nodes,
    yesLabel: label,
    noLabel: label,
  }),
  sysmap: Schema.TaggedStruct("sysmap", {
    nodes: Schema.NonEmptyArray(mapNode),
    links: Schema.Array(link),
  }),
  isotype: Schema.TaggedStruct("isotype", {
    rows: Schema.NonEmptyArray(row),
    icon: label,
    kind,
    per: amount,
    group,
    unit: anyText,
  }),
  quadrant: Schema.TaggedStruct("quadrant", {
    xAxis: AxisSchema,
    yAxis: AxisSchema,
    points: Schema.NonEmptyArray(point),
  }),
  annotated: Schema.TaggedStruct("annotated", { picture, notes: Schema.NonEmptyArray(note) }),
  bars: Schema.TaggedStruct("bars", {
    rows: Schema.NonEmptyArray(row),
    limit: optional(limit),
    unit: anyText,
    max: amount,
  }),
  trend: Schema.TaggedStruct("trend", { labels: someText, series, kind }),
  stacked: Schema.TaggedStruct("stacked", {
    labels: someText,
    series: Schema.NonEmptyArray(SharesSchema),
    kind,
  }),
  funnel: Schema.TaggedStruct("funnel", { stages: Schema.NonEmptyArray(row), kind }),
  sankey: Schema.TaggedStruct("sankey", {
    nodes: Schema.NonEmptyArray(place),
    flows: Schema.NonEmptyArray(movement),
  }),
};

/** @hime5 tako.vocabulary.figure */
export const FigureSchema = Schema.Union([
  partSchemas.flow,
  partSchemas.cycle,
  partSchemas.tree,
  partSchemas.timeline,
  partSchemas.nested,
  partSchemas.fork,
  partSchemas.sysmap,
  partSchemas.isotype,
  partSchemas.quadrant,
  partSchemas.annotated,
  partSchemas.bars,
  partSchemas.trend,
  partSchemas.stacked,
  partSchemas.funnel,
  partSchemas.sankey,
]);

export type Figure = typeof FigureSchema.Type;

export type Written<Name extends Figure["_tag"]> = Omit<
  Extract<Figure, { readonly _tag: Name }>,
  "_tag"
>;

const part =
  <Name extends Figure["_tag"]>(name: Name) =>
  (written: Written<Name>): Written<Name> & { readonly _tag: Name } => ({
    ...written,
    _tag: name,
  });

export const flow = part("flow");
export const cycle = part("cycle");
export const tree = part("tree");
export const timeline = part("timeline");
export const nested = part("nested");
export const fork = part("fork");
export const sysmap = part("sysmap");
export const isotype = part("isotype");
export const quadrant = part("quadrant");
export const annotated = part("annotated");
export const bars = part("bars");
export const trend = part("trend");
export const stacked = part("stacked");
export const funnel = part("funnel");
export const sankey = part("sankey");
