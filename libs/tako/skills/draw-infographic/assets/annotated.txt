import { annotated } from "@r_masseater/tako";

export default annotated({
  picture: { kind: "system", width: 300, height: 220 },
  notes: [
    { side: "left", x: 0.1, y: 0.2, name: "Entrance", note: "takes events from Discord" },
    { side: "left", x: 0.3, y: 0.8, name: "Gate", note: "drops duplicates" },
    { side: "right", x: 0.9, y: 0.35, name: "Writer", note: "14.8 rows each" },
  ],
});
