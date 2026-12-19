import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

function copyStaticImagesPlugin() {
  return {
    name: "copy-public-images",
    apply: "build" as const,
    closeBundle() {
      const publicDir = path.resolve(process.cwd(), "public");
      const distDir = path.resolve(process.cwd(), "dist");
      const srcDir = path.join(publicDir, "images");
      const destDir = path.join(distDir, "images");
      if (fs.existsSync(srcDir)) {
        fs.cpSync(srcDir, destDir, { recursive: true, force: true });
      }
      const rootAssets = [
        "favicon.svg",
        "favicon.ico",
        "favicon-32x32.png",
        "apple-touch-icon.png",
      ];
      for (const asset of rootAssets) {
        const srcAsset = path.join(publicDir, asset);
        if (fs.existsSync(srcAsset)) {
          fs.cpSync(srcAsset, path.join(distDir, asset), { force: true });
        }
      }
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
