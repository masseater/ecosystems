import { trend } from "@r_masseater/tako";

export default trend({
  labels: ["Sep", "Oct", "Nov"],
  series: [{ name: "commits", values: [120, 180, 260] }],
});
