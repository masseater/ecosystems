import { fork } from "@r_masseater/tako";

export default fork({
  before: [
    { kind: "outside", icon: "forum", body: "Discord" },
    { kind: "system", icon: "smart_toy", body: "Gateway" },
  ],
  decide: { kind: "condition", icon: "rule", body: "Allowed?" },
  yes: [{ kind: "data", icon: "database", body: "Store" }],
  no: [{ kind: "system", icon: "block", body: "Drop" }],
  yesLabel: "yes",
  noLabel: "no",
});
