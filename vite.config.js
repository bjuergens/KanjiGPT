import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { gzipSync } from "node:zlib";
import { defineConfig } from "vite";

// Keep wildcard https: in connect-src because arbitrary BYOK LLM endpoints are planned to return.
const PROD_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' https:;";
const PROVERB_SRC = "proverb.jsonl";
const PROVERB_GZ = "proverb.jsonl.gz";

function listFiles(dir, root = dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFiles(full, root));
    } else if (entry.isFile()) {
      results.push(relative(root, full).split("\\").join("/"));
    }
  }
  return results.sort();
}

function kanjigptPwaPlugin() {
  let outDir = "dist";
  return {
    name: "kanjigpt-pwa",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url || "").split("?")[0];
        if (!pathname.endsWith(`/${PROVERB_GZ}`)) return next();
        const body = gzipSync(readFileSync(PROVERB_SRC), { level: 9 });
        res.setHeader("Content-Type", "application/gzip");
        res.end(body);
      });
    },
    transformIndexHtml: {
      order: "pre",
      handler(html, ctx) {
        if (ctx.server) return html;
        return html.replace(
          "<head>",
          `<head>\n    <meta http-equiv="Content-Security-Policy" content="${PROD_CSP}" />`,
        );
      },
    },
    writeBundle() {
      writeFileSync(
        join(outDir, PROVERB_GZ),
        gzipSync(readFileSync(PROVERB_SRC), { level: 9 }),
      );
    },
    closeBundle() {
      const swPath = join(outDir, "sw.js");
      const files = listFiles(outDir).filter((file) => file !== "sw.js");
      const hash = createHash("sha256");
      for (const file of files) {
        hash.update(file);
        hash.update("\0");
        hash.update(readFileSync(join(outDir, file)));
        hash.update("\0");
      }
      const buildId = hash.digest("hex").slice(0, 12);
      const assets = ["./", ...files.map((file) => `./${file}`)];
      const swSource = readFileSync(swPath, "utf8")
        .replace("__BUILD_ID__", buildId)
        .replace("/*__PRECACHE_ASSETS__*/ []", JSON.stringify(assets));
      writeFileSync(swPath, swSource);
    },
  };
}

function formatBerlinTimestamp(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Berlin",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

export default defineConfig({
  base: "./",
  define: {
    "import.meta.env.VITE_BUILD_TIME": JSON.stringify(formatBerlinTimestamp()),
  },
  oxc: {
    jsx: {
      importSource: "preact",
    },
  },
  build: {
    assetsInlineLimit: 0,
  },
  plugins: [kanjigptPwaPlugin()],
});
