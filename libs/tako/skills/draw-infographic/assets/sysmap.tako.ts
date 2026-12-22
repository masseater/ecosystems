import { sysmap } from "@r_masseater/tako";

export default sysmap({
  nodes: [
    { id: "user", kind: "person", icon: "person", body: "Member" },
    { id: "discord", kind: "outside", icon: "forum", body: "Discord" },
    { id: "gw", kind: "system", icon: "smart_toy", body: "Gateway" },
    { id: "worker", kind: "system", icon: "dns", body: "Worker" },
    { id: "do", kind: "data", icon: "database", body: "Durable Object" },
    { id: "r2", kind: "data", icon: "inventory_2", body: "R2" },
  ],
  links: [
    { from: "user", to: "discord" },
    { from: "discord", to: "gw", label: "message" },
    { from: "gw", to: "do", label: "write" },
    { from: "worker", to: "do", label: "read" },
    { from: "do", to: "r2", label: "body", condition: true },
    { from: "user", to: "worker" },
  ],
});
