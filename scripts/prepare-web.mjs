import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const rendererDir = path.join(rootDir, "renderer");
const assetsDir = path.join(rootDir, "assets");
const wwwDir = path.join(rootDir, "www");

fs.rmSync(wwwDir, { recursive: true, force: true });
fs.mkdirSync(path.join(wwwDir, "assets"), { recursive: true });

for (const entry of fs.readdirSync(rendererDir)) {
  const src = path.join(rendererDir, entry);
  const dst = path.join(wwwDir, entry);
  if (fs.statSync(src).isFile()) {
    if (entry === "index.html") {
      const html = fs.readFileSync(src, "utf8").replace(/\.\.\/assets\//g, "assets/");
      fs.writeFileSync(dst, html, "utf8");
    } else {
      fs.copyFileSync(src, dst);
    }
  }
}

for (const iconFile of ["icon.svg", "icon.png"]) {
  const src = path.join(assetsDir, iconFile);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(wwwDir, "assets", iconFile));
  }
}

console.log("Prepared web assets for Capacitor Android in:", wwwDir);
