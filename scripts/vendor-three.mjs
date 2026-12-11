// Rebuilds public/vendor/three.module.js (three.js as one ES module) and
// BufferGeometryUtils.js, so the City view runs without a build step. The page
// maps "three" and that addon's path to them with an import map.
// Run with `npm run vendor:three` after changing the version; commit the output.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "0.170.0";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public", "vendor");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "isocity-vendor-"));

try {
  fs.writeFileSync(path.join(tmp, "package.json"), JSON.stringify({ private: true }));
  execFileSync("npm", ["install", "--no-audit", "--no-fund", "--ignore-scripts", `three@${VERSION}`], { cwd: tmp, stdio: "inherit" });
  const pkg = path.join(tmp, "node_modules", "three");
  fs.mkdirSync(out, { recursive: true });
  fs.copyFileSync(path.join(pkg, "build", "three.module.min.js"), path.join(out, "three.module.js"));
  // The one addon the city's assets use; it imports "three" itself.
  fs.copyFileSync(path.join(pkg, "examples", "jsm", "utils", "BufferGeometryUtils.js"), path.join(out, "BufferGeometryUtils.js"));
  fs.writeFileSync(path.join(out, "THREE-LICENSE.txt"), `three ${VERSION}\n\n${fs.readFileSync(path.join(pkg, "LICENSE"), "utf8").trim()}\n`);
  console.log(`Wrote ${path.relative(root, out)}/three.module.js, BufferGeometryUtils.js and THREE-LICENSE.txt`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
