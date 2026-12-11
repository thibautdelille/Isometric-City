// Rebuilds public/vendor/cannon-es.js (the cannon-es physics engine, one ES
// module with no dependencies), which the City's crashes run on
// (public/city/physics.js). The page maps "cannon-es" to it with an import map.
// Run with `npm run vendor:cannon` after changing the version; commit the output.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "0.20.0";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public", "vendor");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "isocity-vendor-"));

try {
  fs.writeFileSync(path.join(tmp, "package.json"), JSON.stringify({ private: true }));
  execFileSync("npm", ["install", "--no-audit", "--no-fund", "--ignore-scripts", `cannon-es@${VERSION}`], { cwd: tmp, stdio: "inherit" });
  const pkg = path.join(tmp, "node_modules", "cannon-es");
  fs.mkdirSync(out, { recursive: true });
  fs.copyFileSync(path.join(pkg, "dist", "cannon-es.js"), path.join(out, "cannon-es.js"));
  fs.writeFileSync(path.join(out, "CANNON-LICENSE.txt"), `cannon-es ${VERSION}\n\n${fs.readFileSync(path.join(pkg, "LICENSE"), "utf8").trim()}\n`);
  console.log(`Wrote ${path.relative(root, out)}/cannon-es.js and CANNON-LICENSE.txt`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
