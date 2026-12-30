import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const OUT_DIR = path.join(ROOT, "dist-single");
const TMP_DIR = path.join(OUT_DIR, ".tmp");

const MIME_BY_EXT = {
  ".glb": "model/gltf-binary",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".json": "application/json",
};

// Runtime assets used by the playable game (audio, blade/beast/arena GLBs, emblems, chips, cutscenes, refs)
const ACTIVE_ASSET_PREFIXES = [
  "/assets/audio/",
  "/assets/blades/",
  "/assets/cutscenes/",
  "/assets/models/arena-",
  "/assets/models/blade-",
  "/assets/models/inferno-drake-beast.glb",
  "/assets/models/aegis-leviathan-beast.glb",
  "/assets/models/vortex-garuda-beast.glb",
  "/assets/models/chronos-prism-beast.glb",
  "/assets/models/raijin-fang-beast.glb",
  "/assets/models/eclipse-scythe-beast.glb",
  "/assets/models/vulcan-torq-beast.glb",
  "/assets/models/ref-",
];

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function collectInlineAssets() {
  const all = walkFiles(path.join(PUBLIC_DIR, "assets"));
  const map = {};
  let totalRawBytes = 0;

  for (const abs of all) {
    const rel = "/" + path.relative(PUBLIC_DIR, abs).replace(/\\/g, "/");
    if (!ACTIVE_ASSET_PREFIXES.some((p) => rel.startsWith(p))) continue;
    const ext = path.extname(abs).toLowerCase();
    const mime = MIME_BY_EXT[ext] || "application/octet-stream";
    const buf = fs.readFileSync(abs);
    totalRawBytes += buf.length;
    map[rel] = `data:${mime};base64,${buf.toString("base64")}`;
  }

  return { map, count: Object.keys(map).length, totalRawBytes };
}

async function main() {
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });

  console.log("[build:single] Bundling Spirit Blade embed module via Vite...");
  await build({
    root: ROOT,
    configFile: false,
    plugins: [react(), tailwindcss()],
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
    },
    resolve: {
      alias: {
        "@": path.resolve(ROOT, "src"),
      },
    },
    build: {
      outDir: TMP_DIR,
      emptyOutDir: true,
      assetsInlineLimit: 100_000_000,
      cssCodeSplit: false,
      lib: {
        entry: path.resolve(ROOT, "src/embed.tsx"),
        formats: ["es"],
        fileName: () => "spirit-blade.core.mjs",
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  const jsPath = path.join(TMP_DIR, "spirit-blade.core.mjs");
  const cssPath = fs.readdirSync(TMP_DIR).find((f) => f.endsWith(".css"));
  if (!fs.existsSync(jsPath) || !cssPath) {
    throw new Error("Missing built JS or CSS artifact in dist-single/.tmp");
  }

  const coreJs = fs.readFileSync(jsPath, "utf8");
  const coreCss = fs.readFileSync(path.join(TMP_DIR, cssPath), "utf8");
  const { map: assetMap, count, totalRawBytes } = collectInlineAssets();
  console.log(
    `[build:single] Embedded ${count} runtime assets (${(totalRawBytes / (1024 * 1024)).toFixed(2)} MB raw).`
  );

  const prelude =
    `if (typeof window !== "undefined") {\n` +
    `  window.__SPIRIT_BLADE_EMBEDDED__ = true;\n` +
    `  window.__SPIRIT_BLADE_CSS__ = ${JSON.stringify(coreCss)};\n` +
    `  window.__SPIRIT_BLADE_INLINE_ASSETS__ = Object.assign(${JSON.stringify(assetMap)}, window.__SPIRIT_BLADE_INLINE_ASSETS__ || {});\n` +
    `}\n`;

  // 1. Single ES Module Integration File (import { mountSpiritBlade } or <spirit-blade-game>)
  const esmOutPath = path.join(OUT_DIR, "spirit-blade-game.mjs");
  fs.writeFileSync(esmOutPath, `${prelude}\n${coreJs}`, "utf8");

  // 2. Single Self-Contained HTML File (open directly or <iframe src="...">)
  const safeInlineJs = `${prelude}\n${coreJs}`
    .replace(/<\/script>/gi, "<\\/script>");
  const htmlOutPath = path.join(OUT_DIR, "spirit-blade-game.html");
  const html = `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
    <title>SPIRIT BLADE — Single-File 3D Blade Arena</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Chakra+Petch:ital,wght@0,500;0,600;0,700;1,700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet" />
    <style>${coreCss}</style>
  </head>
  <body class="bg-[#040816] text-slate-100 antialiased selection:bg-cyan-400/30 selection:text-cyan-100 overflow-x-hidden">
    <spirit-blade-game initial-route="landing"></spirit-blade-game>
    <script type="module">${safeInlineJs}</script>
  </body>
</html>`;
  fs.writeFileSync(htmlOutPath, html, "utf8");

  fs.rmSync(TMP_DIR, { recursive: true, force: true });

  const esmMb = (fs.statSync(esmOutPath).size / (1024 * 1024)).toFixed(2);
  const htmlMb = (fs.statSync(htmlOutPath).size / (1024 * 1024)).toFixed(2);
  console.log(`[build:single] Created ${esmOutPath} (${esmMb} MB)`);
  console.log(`[build:single] Created ${htmlOutPath} (${htmlMb} MB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
