import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    include: ["src/**/*.test.{ts,tsx}"],
    // node por padrão: em jsdom o Uint8Array vem de outro realm e o
    // `instanceof` do jose falha ao assinar o JWT. Testes de componente
    // declaram `// @vitest-environment jsdom` no topo do arquivo.
    environment: "node",
  },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
