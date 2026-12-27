import { defineConfig, type ProxyOptions, type Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { parseRuntimeConfig } from "./src/config.ts";
const port = Number(process.env.SAGE_PORT ?? 15443);
const origin = `https://localhost:${port}`;
const configPath = process.env.SAGE_PUBLIC_CONFIG;
const config = configPath
  ? parseRuntimeConfig(JSON.parse(readFileSync(configPath, "utf8")), origin)
  : undefined;
const certPath = process.env.SAGE_TLS_CERT;
const keyPath = process.env.SAGE_TLS_KEY;
const https =
  certPath && keyPath
    ? { cert: readFileSync(certPath), key: readFileSync(keyPath) }
    : undefined;
const middleware: Plugin = {
  name: "public-runtime-config",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url?.split("?")[0] !== "/runtime-config.json") return next();
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Type", "application/json");
      res.statusCode = config ? 200 : 503;
      res.end(JSON.stringify(config ?? { message: "运行配置不可用" }));
    });
  },
  configurePreviewServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url?.split("?")[0] !== "/runtime-config.json") return next();
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Type", "application/json");
      res.statusCode = config ? 200 : 503;
      res.end(JSON.stringify(config ?? { message: "运行配置不可用" }));
    });

    const index = resolve(
      server.config.root,
      server.config.build.outDir,
      "index.html",
    );
    const serveDocument = (
      req: IncomingMessage,
      res: ServerResponse,
      next: () => void,
    ) => {
      if (
        !["GET", "HEAD"].includes(req.method ?? "") ||
        req.url?.split("?")[0] !== "/index.html"
      ) {
        next();
        return;
      }
      const nonce = randomBytes(18).toString("base64url");
      const html = readFileSync(index, "utf8").replace(
        'nonce="__SAGE_STYLE_NONCE__"',
        `nonce="${nonce}"`,
      );
      res.writeHead(200, {
        ...headers,
        "Content-Type": "text/html; charset=utf-8",
        "Content-Length": Buffer.byteLength(html),
        "Content-Security-Policy": headers["Content-Security-Policy"].replace(
          "'unsafe-inline'",
          `'nonce-${nonce}'`,
        ),
      });
      res.end(req.method === "HEAD" ? undefined : html);
    };
    server.middlewares.use(serveDocument);
    return () => server.middlewares.use(serveDocument);
  },
};
const proxy: Record<string, ProxyOptions> = {
  "/api/mud": {
    target: process.env.SAGE_MUD_TARGET ?? "http://127.0.0.1:11500",
    changeOrigin: false,
    headers: {
      "X-Forwarded-Proto": "https",
      "X-Forwarded-Host": `localhost:${port}`,
    },
  },
};
const headers = {
  "Cache-Control": "no-store",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' https://res.wx.qq.com/open/js/jweixin-1.2.0.js https://open.work.weixin.qq.com/wwopen/js/jwxwork-1.0.0.js; style-src 'self' 'unsafe-inline'; connect-src 'self' https://open.work.weixin.qq.com/wwopen/openData/agentConfig https://open.work.weixin.qq.com/wwopen/openData/checkSession https://open.work.weixin.qq.com/wwopen/openData/getOpenData; frame-src https://open.work.weixin.qq.com/wwopen/openData/frame/index; img-src 'self' data: https://wwcdn.weixin.qq.com/node/wework/images/1x1-00000000.91e42db1c6.png; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
};
export default defineConfig({
  plugins: [
    vue({
      template: {
        compilerOptions: { isCustomElement: (tag) => tag === "ww-open-data" },
      },
    }),
    middleware,
  ],
  server: {
    port,
    strictPort: true,
    https,
    proxy,
    headers,
    fs: { strict: true, allow: [process.cwd()] },
  },
  preview: {
    port,
    strictPort: true,
    https,
    proxy,
    headers: {
      ...headers,
      "Content-Security-Policy": headers["Content-Security-Policy"].replace(
        "style-src 'self' 'unsafe-inline'",
        "style-src 'self'",
      ),
    },
  },
  build: { target: "es2023", rolldownOptions: { output: { codeSplitting: false } } },
});
