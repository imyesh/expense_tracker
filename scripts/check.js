const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const root = path.join(__dirname, "..");

const jsFiles = [
  "api/index.js",
  "server/app.js",
  "server/auth.js",
  "server/budgets.js",
  "server/categories.js",
  "server/db.js",
  "server/expenses.js",
  "server/middleware.js",
  "server/server.js",
  "scripts/init-db.js",
  "scripts/check.js",
  "public/js/api.js",
  "public/js/app.js",
  "public/js/auth.js",
  "tests/expenses.test.js",
  "tests/routes.test.js"
];

for (const rel of jsFiles) {
  execFileSync(process.execPath, ["--check", path.join(root, rel)], { stdio: "inherit" });
}

for (const jsonRel of ["package.json", "vercel.json", "public/manifest.webmanifest"]) {
  JSON.parse(fs.readFileSync(path.join(root, jsonRel), "utf8"));
}

console.log("All JavaScript syntax and JSON configuration checks passed.");
