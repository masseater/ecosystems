import { timeline } from "@r_masseater/tako";

export default timeline({
  events: [
    {
      when: "2026-10-12",
      kind: "system",
      icon: "rocket_launch",
      body: "Work starts",
      note: "not public yet",
    },
    {
      when: "2026-11-28",
      kind: "amount",
      icon: "payments",
      body: "$13 a day",
      note: "cost accepted",
    },
    { when: "before launch", kind: "condition", icon: "rule", body: "Fewer indexes" },
    { when: "after launch", kind: "data", icon: "database", body: "Move to R2" },
  ],
});
