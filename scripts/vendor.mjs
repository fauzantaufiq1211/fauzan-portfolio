import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build as esbuildBuild } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const supabaseOutFile = path.join(rootDir, "js", "vendor", "supabase-js.js");
const lenisOutFile = path.join(rootDir, "js", "vendor", "lenis.js");

// Bundle pinned dependencies into self-hosted ES modules to avoid third-party script CDNs.
export async function buildVendor() {
  await mkdir(path.dirname(supabaseOutFile), { recursive: true });
  await Promise.all([
    esbuildBuild({
      stdin: {
        contents: 'export * from "@supabase/supabase-js";',
        resolveDir: rootDir,
        loader: "js",
      },
      bundle: true,
      format: "esm",
      platform: "browser",
      minify: true,
      charset: "utf8",
      outfile: supabaseOutFile,
    }),
    esbuildBuild({
      stdin: {
        contents: 'export { default } from "lenis";',
        resolveDir: rootDir,
        loader: "js",
      },
      bundle: true,
      format: "esm",
      platform: "browser",
      minify: true,
      charset: "utf8",
      outfile: lenisOutFile,
    }),
  ]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildVendor().catch((error) => {
    console.error("Vendor bundle failed:", error);
    process.exit(1);
  });
}
