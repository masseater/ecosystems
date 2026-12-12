import { otlp } from "@r_masseater/workers-otel/vitest-otlp";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [otlp({ semconv: true })],
  test: { include: ["*.fixture.ts"] },
});
