import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const getFolder = (name: string) =>
  fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
  resolve: { alias: { src: getFolder("src"), hidden: getFolder("hidden") } },
});
