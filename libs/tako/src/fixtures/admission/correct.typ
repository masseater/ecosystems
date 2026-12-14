#import "/.tako/tako.typ": *
#show: figure

#fork(
  before: (
    (kind: "person", icon: "person", body: [Member]),
    (kind: "outside", icon: "forum", body: [Discord]),
    (kind: "system", icon: "smart_toy", body: [Gateway]),
  ),
  decide: (kind: "condition", icon: "rule", body: [Allowed?]),
  yes: ((kind: "data", icon: "database", body: [Store]),),
  no: ((kind: "system", icon: "block", body: [Drop]),),
  yes-label: [\$0.002 a message],
  no-label: [free],
)
