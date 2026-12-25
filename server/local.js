// Node development server. Production Pages Functions use the same API with D1.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath, pathToFileURL } from "node:url";
import { handle, limit } from "./api.js";

export function openStore(file = ":memory:") {
  const db = new DatabaseSync(file);
  db.exec(
    "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;",
  );
  for (const file of [
    "0001_counter",
    "0002_access",
    "0003_owner",
    "0004_sync",
    "0005_team",
    "0006_business_selection",
  ])
    db.exec(
      readFileSync(
        new URL(`../migrations/${file}.sql`, import.meta.url),
        "utf8",
      ),
    );
  return {
    prepare(query) {
      const stmt = db.prepare(query);
      return {
        bind: (...args) => ({
          run: () => ({ results: stmt.all(...args) }),
          first: () => stmt.get(...args),
        }),
      };
    },
    batch(statements) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const results = statements.map((s) => s.run());
        db.exec("COMMIT");
        return results;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    close: () => db.close(),
  };
}
const types = {
  webmanifest: "application/manifest+json",
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
  wasm: "application/wasm",
  gz: "application/octet-stream",
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  css: "text/css",
  svg: "image/svg+xml",
  woff2: "font/woff2",
  txt: "text/plain",
};
const folder = fileURLToPath(new URL("../public/", import.meta.url));
const security = Object.fromEntries(
  readFileSync(folder + "_headers", "utf8")
    .trim()
    .split("\n")
    .slice(1)
    .map((line) => {
      const i = line.indexOf(":");
      return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
    }),
);
export function server(store) {
  return createServer(async (req, res) => {
    try {
      const preview = process.env.CODEX_PREVIEW_HOST;
      const base = preview
        ? "https://" + preview
        : "http://" + req.headers.host;
      const url = new URL(base + req.url);
      if (url.pathname.startsWith("/api/")) {
        const chunks = [];
        let bytes = 0;
        for await (const chunk of req) {
          bytes += chunk.length;
          if (bytes > limit) {
            res.writeHead(413).end();
            return;
          }
          chunks.push(chunk);
        }
        const result = await handle(
          new Request(url, {
            method: req.method,
            headers: req.headers,
            body: bytes ? Buffer.concat(chunks) : undefined,
          }),
          store,
          req.socket.remoteAddress,
          process.env,
        );
        res
          .writeHead(result.status, Object.fromEntries(result.headers))
          .end(Buffer.from(await result.arrayBuffer()));
        return;
      }
      const file = url.pathname === "/" ? "/index.html" : url.pathname;
      const type = types[file.split(".").pop()];
      if (
        !Object.hasOwn(types, file.split(".").pop()) ||
        !/^\/(?:js\/|assets\/|vendor\/)?[\w.-]+$/.test(file)
      )
        throw Error();
      const asset = readFileSync(folder + file.slice(1));
      res
        .writeHead(200, {
          ...security,
          "Content-Type": type,
          "Cache-Control": "no-cache",
        })
        .end(asset);
    } catch {
      res.writeHead(404).end("Not found");
    }
  });
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  try {
    process.loadEnvFile();
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  mkdirSync(".data", { recursive: true, mode: 0o700 });
  const port = Number(process.env.PORT || 3000);
  const host = process.env.CODEX_PREVIEW_HOST ? "0.0.0.0" : "127.0.0.1";
  server(openStore(".data/counter.sqlite")).listen(port, host, () =>
    console.log("Sprint Katha at http://localhost:" + port),
  );
}
