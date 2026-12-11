// Callers run dist/ without npm install, so the bundle is self-contained and committed.
import { build } from "esbuild"

await build({
  entryPoints: ["src/cli.ts"],
  bundle: true,
  platform: "node",
  target: "node26",
  format: "esm",
  outfile: "dist/cli.mjs",
  legalComments: "none",
  banner: { js: "// Built by build.mjs from src/. Do not edit." },
})
