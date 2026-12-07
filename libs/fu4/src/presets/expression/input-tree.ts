import { Option, Record as Rec, pipe } from "effect";

/**
 * A position in the tree of untrusted workflow context inputs, with its full dotted path and its
 * children.
 */
export interface InputNode {
  readonly path: string;
  readonly children: Readonly<Record<string, InputNode>>;
}

/** Compact nested description of the untrusted input tree, from which the full nodes are built. */
interface Spec {
  readonly [name: string]: Spec;
}

/**
 * Spec of an input with no further fields.
 * @hime5 fu4.input-tree.leaf
 */
const LEAF: Spec = {};

/**
 * Spec of a commit author, whose name and email are user controlled.
 * @hime5 fu4.input-tree.author
 */
const AUTHOR: Spec = { email: LEAF, name: LEAF };

/**
 * Spec of an event payload with an untrusted body, such as a comment or review.
 * @hime5 fu4.input-tree.body
 */
const BODY: Spec = { body: LEAF };

/**
 * Spec of an event payload with an untrusted title and body, such as an issue or discussion.
 * @hime5 fu4.input-tree.text
 */
const TEXT: Spec = { title: LEAF, body: LEAF };

/**
 * Spec of the github context fields that an outside user can control and that are unsafe to inline
 * into a script.
 * @hime5 fu4.input-tree.github
 */
const GITHUB: Spec = {
  event: {
    issue: TEXT,
    pull_request: {
      ...TEXT,
      head: { ref: LEAF, label: LEAF, repo: { default_branch: LEAF } },
    },
    comment: BODY,
    review: BODY,
    review_comment: BODY,
    pages: { "*": { page_name: LEAF } },
    commits: { "*": { message: LEAF, author: AUTHOR } },
    head_commit: { message: LEAF, author: AUTHOR },
    discussion: TEXT,
  },
  head_ref: LEAF,
};

/** Expands a spec into nodes that carry their full dotted path. */
const build =
  (path: string) =>
  (spec: Spec): InputNode => ({
    path,
    children: pipe(
      spec,
      Rec.map((child, name) => build(`${path}.${name}`)(child)),
    ),
  });

/**
 * Untrusted input trees by context name, where lookups of a dotted expression begin.
 * @hime5 fu4.input-tree.roots
 */
export const ROOTS: Readonly<Record<string, InputNode>> = { github: build("github")(GITHUB) };

/** Steps from an input node to its field of a given name. */
export const childOf =
  (name: string) =>
  (node: InputNode): Option.Option<InputNode> =>
    Rec.get(node.children, name);

/** Tells whether an input node is a final user controlled value with no fields below it. */
export const isLeaf = (node: InputNode): boolean => Rec.isEmptyRecord(node.children);

/**
 * Lists what a wildcard or filter over an input node reaches: the array element when it is a list,
 * otherwise every field.
 */
export const elementsOf = (node: InputNode): readonly InputNode[] =>
  pipe(
    childOf("*")(node),
    Option.match({ onNone: () => Rec.values(node.children), onSome: (elem) => [elem] }),
  );
