import { defineConfig, type Plugin } from "vite";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, join, relative } from "node:path";

const root = resolve(import.meta.dirname, "site");

/** Replaces <!--@name--> with site/partials/name.html so nav/footer/head have one source. */
function partials(): Plugin {
  return {
    name: "ws-partials",
    transformIndexHtml: {
      order: "pre",
      handler: (html) =>
        html.replace(/<!--@([a-z-]+)-->/g, (_, name: string) => readFileSync(join(root, "partials", `${name}.html`), "utf8")),
    },
  };
}

function htmlInputs(dir: string, out: Record<string, string> = {}) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (f === "partials" || f === "public" || f === "js" || f === "css") continue;
    if (statSync(p).isDirectory()) htmlInputs(p, out);
    else if (f.endsWith(".html")) out[relative(root, p).replace(/\.html$/, "").replace(/\//g, "_") || "index"] = p;
  }
  return out;
}

export default defineConfig({
  root,
  plugins: [partials()],
  build: {
    outDir: resolve(import.meta.dirname, "dist"),
    emptyOutDir: true,
    assetsDir: "assets/build",
    rollupOptions: { input: htmlInputs(root) },
  },
});
