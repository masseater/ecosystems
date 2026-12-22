import { flow } from "@r_masseater/tako";

export default flow({
  hero: { big: "about $13", caption: "per day, 500 servers", to: 2 },
  nodes: [
    { kind: "outside", icon: "forum", body: "Discord", note: "1M messages a day" },
    { kind: "system", icon: "smart_toy", body: "Gateway" },
    { kind: "data", icon: "database", body: "Durable Object", note: "14.8 rows each" },
    { kind: "condition", icon: "balance", body: "Acceptable?" },
  ],
});
