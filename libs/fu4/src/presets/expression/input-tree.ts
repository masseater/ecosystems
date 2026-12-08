import { Option, Record as Rec, pipe } from "effect";

/** @hime5 fu4.input-tree.input-node */
export interface InputNode {
  readonly path: string;
  readonly children: Readonly<Record<string, InputNode>>;
}

/** @hime5 fu4.input-tree.spec */
interface Spec {
  readonly [name: string]: Spec;
}

/** @hime5 fu4.input-tree.leaf */
const LEAF: Spec = {};

/** @hime5 fu4.input-tree.author */
const AUTHOR: Spec = { email: LEAF, name: LEAF };

/** @hime5 fu4.input-tree.body */
const BODY: Spec = { body: LEAF };

/** @hime5 fu4.input-tree.text */
const TEXT: Spec = { title: LEAF, body: LEAF };

/** @hime5 fu4.input-tree.github */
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

const build =
  (path: string) =>
  (spec: Spec): InputNode => ({
    path,
    children: pipe(
      spec,
      Rec.map((child, name) => build(`${path}.${name}`)(child)),
    ),
  });

/** @hime5 fu4.input-tree.roots */
export const ROOTS: Readonly<Record<string, InputNode>> = { github: build("github")(GITHUB) };

export const childOf =
  (name: string) =>
  (node: InputNode): Option.Option<InputNode> =>
    Rec.get(node.children, name);

export const isLeaf = (node: InputNode): boolean => Rec.isEmptyRecord(node.children);

export const elementsOf = (node: InputNode): readonly InputNode[] =>
  pipe(
    childOf("*")(node),
    Option.match({ onNone: () => Rec.values(node.children), onSome: (elem) => [elem] }),
  );
