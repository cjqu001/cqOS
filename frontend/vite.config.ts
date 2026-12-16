/// <reference types="vitest" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
import { execSync } from "node:child_process";

function commit(): string {
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "uncommitted";
  }
}

// Modes:
//   development (default) – local app, talks to the FastAPI backend when it is running
//   demo   – static build for GitHub Pages (base /cqOS/), synthetic data only
//   single – one self-contained HTML file (docs/CQ-OS-Preview.html)
export default defineConfig(({ mode }) => ({
  base: mode === "demo" ? "/cqOS/" : "./",
  plugins: [react(), ...(mode === "single" ? [viteSingleFile()] : [])],
  define: {
    __CQ_VERSION__: JSON.stringify(process.env.npm_package_version ?? "0.1.0"),
    __CQ_COMMIT__: JSON.stringify(commit()),
    __CQ_BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
    __CQ_DEMO__: JSON.stringify(mode === "demo" || mode === "single"),
  },
  build: {
    outDir: mode === "single" ? "dist-single" : "dist",
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
  },
  server: {
    port: 5173,
    allowedHosts: [".ts.net"], // the computer's Tailscale name, for opening the app on a phone
    // Keep the address the browser used (the string shorthand would rewrite it), so the backend can tell
    // another device from this computer: mail is for this computer only.
    proxy: { "/api": { target: process.env.CQOS_API ?? "http://127.0.0.1:8000", changeOrigin: false } },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test-setup.ts"],
  },
}));
