import path from "path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

function spiritOracleApiPlugin(): Plugin {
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
        req.on("end", () => {
          try {
            const parsed = JSON.parse(raw || "{}");
            const promptText = String(parsed.prompt || "").slice(0, 200);
            const instinct = String(parsed.instinct || "attack");
            const element = String(parsed.element || "");
            const combined = `${promptText} ${element}`.trim();
            res.setHeader("Content-Type", "application/json");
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

export default defineConfig({
  plugins: [react(), tailwindcss(), spiritOracleApiPlugin()],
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
});
