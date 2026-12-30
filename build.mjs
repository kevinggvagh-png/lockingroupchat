import { build } from "esbuild";
import { mkdir, copyFile, rm } from "node:fs/promises";
const url = (process.env.SUPABASE_URL || "").trim().replace(/\/$/, "");
const key = (process.env.SUPABASE_PUBLISHABLE_KEY || "").trim();
if (
  !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) ||
  !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)
) {
  throw Error(
    "Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in Netlify. Use the public sb_publishable_ key.",
  );
}
await rm("dist", { recursive: true, force: true });
await mkdir("dist/static", { recursive: true });
for (const path of ["index.html", "static/ui.css", "static/sky.svg"])
  await copyFile(path, "dist/" + path);
await build({
  entryPoints: ["static/ui.js"],
  bundle: true,
  minify: true,
  target: "es2020",
  outfile: "dist/static/ui.js",
  define: { PROJECT_URL: JSON.stringify(url), PUBLIC_KEY: JSON.stringify(key) },
});
