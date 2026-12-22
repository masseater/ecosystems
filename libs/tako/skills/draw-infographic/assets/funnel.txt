import { funnel } from "@r_masseater/tako";

export default funnel({
  stages: [
    { label: "visit", value: 1000 },
    { label: "sign up", value: 400 },
    { label: "purchase", value: 80 },
  ],
});
