import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

function copyStaticImagesPlugin() {
  return {
    name: "copy-public-images",
    apply: "build" as const,
    closeBundle() {
      const srcDir = path.resolve(process.cwd(), "public", "images");
      const destDir = path.resolve(process.cwd(), "dist", "images");
      if (!fs.existsSync(srcDir)) return;
      fs.cpSync(srcDir, destDir, { recursive: true, force: true });
    },
  };
}

export default defineConfig({
  plugins: [react(), copyStaticImagesPlugin()],
  publicDir: false,
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
  },
});
