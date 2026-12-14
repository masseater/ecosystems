#import "/.tako/tako.typ": *
#show: figure

#tree(root: (kind: "system", icon: "folder", body: [plugin], children: (
  (kind: "data", icon: "description", body: [skill], children: (
    (kind: "data", body: [SKILL.md]),
    (kind: "data", body: [references]),
  )),
  (kind: "data", icon: "description", body: [hooks]),
  (kind: "data", icon: "description", body: [scripts]),
)))
