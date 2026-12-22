import { stacked } from "@r_masseater/tako";

export default stacked({
  labels: ["now", "fewer indexes"],
  series: [
    { name: "message", values: [10, 6] },
    { name: "phrase_use", values: [4, 2] },
  ],
});
