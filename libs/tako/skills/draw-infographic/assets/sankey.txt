import { sankey } from "@r_masseater/tako";

export default sankey({
  nodes: [
    { name: "Discord", kind: "outside" },
    { name: "Gateway", kind: "system" },
    { name: "DO", kind: "data" },
    { name: "R2", kind: "data" },
  ],
  flows: [
    { from: "Discord", to: "Gateway", value: 10 },
    { from: "Gateway", to: "DO", value: 7 },
    { from: "Gateway", to: "R2", value: 3 },
  ],
});
