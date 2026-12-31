import fs from "fs";
import path from "path";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const ALLOWED_RINGS = new Set([
  "inferno_drake",
  "aegis_leviathan",
  "vortex_garuda",
  "chronos_valkyrie",
  "raijin_fang",
  "eclipse_scythe",
  "vulcan_torq",
]);

function spiritOracleApiPlugin(serverEnv: Record<string, string>): Plugin {
  const baseUrl = (serverEnv.OMNIROUTE_BASE_URL || "http://127.0.0.1:20128/v1").replace(/\/$/, "");
  const apiKey = serverEnv.OMNIROUTE_API_KEY || "";
  const enabled = Boolean(apiKey) || serverEnv.OMNIROUTE_ENABLED === "true";
  const model = serverEnv.OMNIROUTE_MODEL || "auto";

  return {
    name: "spirit-oracle-api",
    configureServer(server) {
      server.middlewares.use("/api/oracle", (req, res, next) => {
        if (req.method !== "POST") return next();
        let raw = "";
        req.on("data", (chunk) => {
          raw += chunk;
          if (raw.length > 8192) raw = raw.slice(0, 8192);
        });
        req.on("end", async () => {
          res.setHeader("Content-Type", "application/json");
          try {
            const parsed = JSON.parse(raw || "{}");
            const promptText = String(parsed.prompt || "").slice(0, 200);
            const instinct = String(parsed.instinct || "attack");
            const element = String(parsed.element || "");
            const driver = String(parsed.driver || "hybrid");
            const combined = `${promptText} ${element}`.trim();

            if (enabled) {
              try {
                const headers: Record<string, string> = {
                  "Content-Type": "application/json",
                };
                if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

                const aiResp = await fetch(`${baseUrl}/chat/completions`, {
                  method: "POST",
                  headers,
                  body: JSON.stringify({
                    model,
                    temperature: 0.7,
                    max_tokens: 180,
                    messages: [
                      {
                        role: "system",
                        content:
                          "You are the Spirit Blade Oracle. Reply strictly with valid JSON: {\"name\":\"<=26 chars\",\"ringId\":\"one of: inferno_drake|aegis_leviathan|vortex_garuda|chronos_valkyrie|raijin_fang|eclipse_scythe|vulcan_torq\",\"lore\":\"one vivid sentence <=120 chars\"}.",
                      },
                      {
                        role: "user",
                        content: `Concept: "${combined || element}". Instinct: ${instinct}. Element: ${element}. Driver: ${driver}.`,
                      },
                    ],
                  }),
                  signal: AbortSignal.timeout(1800),
                });

                if (aiResp.ok) {
                  const aiJson = (await aiResp.json()) as {
                    choices?: Array<{ message?: { content?: string } }>;
                  };
                  const content = aiJson.choices?.[0]?.message?.content || "";
                  const jsonMatch = content.match(/\{[\s\S]*\}/);
                  if (jsonMatch) {
                    const suggestion = JSON.parse(jsonMatch[0]) as {
                      name?: unknown;
                      ringId?: unknown;
                      lore?: unknown;
                    };
                    const suggestedRingId =
                      typeof suggestion.ringId === "string" && ALLOWED_RINGS.has(suggestion.ringId)
                        ? suggestion.ringId
                        : undefined;
                    const suggestedName =
                      typeof suggestion.name === "string" && suggestion.name.trim().length >= 2
                        ? suggestion.name.trim().slice(0, 28)
                        : undefined;
                    const lore =
                      typeof suggestion.lore === "string" && suggestion.lore.trim().length > 0
                        ? suggestion.lore.trim().slice(0, 140)
                        : undefined;

                    res.end(
                      JSON.stringify({
                        ok: true,
                        source: "omniroute",
                        concept: combined,
                        instinct,
                        suggestedName,
                        suggestedRingId,
                        lore,
                        timestamp: Date.now(),
                      })
                    );
                    return;
                  }
                }
              } catch {
                // Fall back to deterministic server response if OmniRoute is unreachable or timed out
              }
            }

            res.end(
              JSON.stringify({
                ok: true,
                source: "server",
                concept: combined,
                instinct,
                timestamp: Date.now(),
              })
            );
          } catch {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: "Invalid Oracle request payload" }));
          }
        });
      });
    },
  };
}

function singleFileDownloadPlugin(): Plugin {
  const ALLOWED = new Map<string, string>([
    ["/download/spirit-blade-game.html", "text/html; charset=utf-8"],
    ["/download/spirit-blade-game.mjs", "application/javascript; charset=utf-8"],
    ["/download/spirit-blade-single.zip", "application/zip"],
    ["/download/spirit-blade-full-project.zip", "application/zip"],
    ["/download/spirit-blade-models.zip", "application/zip"],
  ]);
  const singleDir = path.resolve(__dirname, "dist-single");

  return {
    name: "single-file-download",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url || "").split("?")[0];
        const mime = ALLOWED.get(cleanUrl);
        if (!mime) return next();
        const fileName = path.basename(cleanUrl);
        const filePath = path.join(singleDir, fileName);
        if (!fs.existsSync(filePath)) {
          res.statusCode = 404;
          res.end(`Missing ${fileName}. Run: npm run build:single`);
          return;
        }
        const stat = fs.statSync(filePath);
        res.setHeader("Content-Type", mime);
        res.setHeader("Content-Length", String(stat.size));
        res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
        fs.createReadStream(filePath).pipe(res);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const serverEnv = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [react(), tailwindcss(), spiritOracleApiPlugin(serverEnv), singleFileDownloadPlugin()],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    server: {
      port: 5175,
      strictPort: true,
      host: true,
    },
  };
});
