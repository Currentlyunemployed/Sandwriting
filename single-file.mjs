/* Builds beach.html: the whole beach in one file that opens with a double click. Run with: npm run single */
import { build } from "vite";
import { writeFileSync } from "node:fs";

const out = await build({
  configFile: false, logLevel: "warn", define: { "process.env.NODE_ENV": '"production"' },
  build: { write: false, minify: true, lib: { entry: "src/main.tsx", formats: ["iife"], name: "Beach" } },
});
const js = (Array.isArray(out) ? out[0] : out).output.find((f) => f.type === "chunk").code.replaceAll("</script", "<\\/script");
const css = "html,body{margin:0;height:100%;background:#DDB9A2;overscroll-behavior:none}#root{height:100vh;height:100dvh}#root>div{height:100%!important}";
writeFileSync("beach.html", `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Write in the sand</title><style>${css}</style></head><body><div id="root"></div><script>${js}</script></body></html>
`);
console.log("beach.html is ready");
