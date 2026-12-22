import { quadrant } from "@r_masseater/tako";

export default quadrant({
  xAxis: { name: "effort", low: "small", high: "large" },
  yAxis: { name: "effect", low: "small", high: "large" },
  points: [
    { x: 0.2, y: 0.8, label: "fewer indexes", kind: "amount", hero: true },
    { x: 0.75, y: 0.7, label: "move to R2", kind: "data" },
    { x: 0.3, y: 0.25, label: "do nothing", kind: "outside" },
  ],
});
