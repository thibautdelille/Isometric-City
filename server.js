// Serves the game (public/) on this machine only: http://127.0.0.1:5180.
// There's nothing to build: the page loads its ES modules as they are, three.js
// and cannon-es from public/vendor/ through the import map in index.html. Like
// Rodin's server, it listens on 127.0.0.1 and answers only requests addressed
// to it there (the Host header), so a web page can't reach it through DNS
// rebinding. Only GET and HEAD: the game keeps its state in the browser.
//
// To host it (city.tibo.dev on Railway), set PUBLIC_HOSTS to the names it's
// served under, comma-separated: it then listens on every interface, as a
// host's proxy needs, and still answers only requests addressed to those names.
// Without PUBLIC_HOSTS nothing changes: 127.0.0.1 only.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT) || 5180;
const PUBLIC = (process.env.PUBLIC_HOSTS || "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
const HOST = PUBLIC.length ? "0.0.0.0" : "127.0.0.1";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
};
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, ...PUBLIC]);

const server = http.createServer((req, res) => {
  if (!HOSTS.has((req.headers.host || "").toLowerCase())) return send(res, 421, "Misdirected request");
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed");
  let file;
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
  } catch {
    return send(res, 400, "Bad request");
  }
  // Nothing outside public/.
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return send(res, 403, "Forbidden");
  fs.stat(file, (err, stat) => {
    if (!err && stat.isDirectory()) file = path.join(file, "index.html");
    fs.readFile(file, (err, body) => {
      if (err) return send(res, 404, "Not found");
      res.writeHead(200, {
        "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
        // Always fresh while you work on it, and after each deploy; the files are small.
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(req.method === "HEAD" ? undefined : body);
    });
  });
});

function send(res, status, text) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(text);
}

server.listen(PORT, HOST, () =>
  console.log(PUBLIC.length ? `Isometric City: serving ${PUBLIC.join(", ")} on port ${PORT}` : `Isometric City: http://${HOST}:${PORT}`),
);
