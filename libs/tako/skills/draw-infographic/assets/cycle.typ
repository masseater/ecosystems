#import "/.tako/tako.typ": *
#show: figure

#cycle(
  hero: (big: [3 days], caption: [per round]),
  nodes: (
    (kind: "person", icon: "person", body: [Owner]),
    (kind: "system", icon: "smart_toy", body: [Agent]),
    (kind: "data", icon: "description", body: [Pull request]),
    (kind: "condition", icon: "rule", body: [Checks]),
    (kind: "system", icon: "merge", body: [Merge]),
  ),
)
