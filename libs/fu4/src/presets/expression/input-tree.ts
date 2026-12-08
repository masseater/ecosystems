import { Option, Record as Rec, pipe } from "effect";

export interface InputNode {
  readonly path: string;
  readonly children: Readonly<Record<string, InputNode>>;
}

interface Spec {
  readonly [name: string]: Spec;
}

/** @hime5 fu4.input-tree.leaf Spec of an input with no further fields. */
const LEAF: Spec = {};

/** @hime5 fu4.input-tree.author Spec of a commit author, whose name and email are user controlled. */
const AUTHOR: Spec = { email: LEAF, name: LEAF };

/** @hime5 fu4.input-tree.body Spec of an event payload with an untrusted body, such as a comment or review. */
const BODY: Spec = { body: LEAF };

/** @hime5 fu4.input-tree.text Spec of an event payload with an untrusted title and body, such as an issue or discussion. */
const TEXT: Spec = { title: LEAF, body: LEAF };

/** @hime5 fu4.input-tree.github Spec of the github context fields that an outside user can control and that are unsafe to inline into a script. */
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

/** @hime5 fu4.input-tree.roots Untrusted input trees by context name, where lookups of a dotted expression begin. */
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
