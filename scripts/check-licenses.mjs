#!/usr/bin/env node
// Fails if a production dependency uses a licence outside the allow list.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const packagesDir = join(root, "packages");

const ALLOWED = new Set([
  "MIT",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "ISC",
  "0BSD",
  "BlueOak-1.0.0",
  "CC0-1.0",
  "CC-BY-4.0",
  "Unlicense",
]);

function listPackageJsonDirs(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (!statSync(path).isDirectory()) continue;
    const pkgPath = join(path, "package.json");
    try {
      readFileSync(pkgPath);
      found.push(path);
    } catch {
      // not a package
    }
  }
  return found;
}

function readLicenseField(packagePath) {
  const pkg = JSON.parse(readFileSync(join(packagePath, "package.json"), "utf8"));
  return pkg.license ?? pkg.licence ?? null;
}

function depsFromLock() {
  const lockPath = join(root, "package-lock.json");
  let lock;
  try {
    lock = JSON.parse(readFileSync(lockPath, "utf8"));
  } catch {
    console.error("check-licenses: missing package-lock.json — run npm install");
    process.exit(2);
  }
  const violations = [];
  const packages = lock.packages ?? {};
  for (const [path, meta] of Object.entries(packages)) {
    if (!path || !meta || path === "") continue;
    if (path.startsWith("packages/") || path.startsWith("node_modules/")) {
      const license = meta.license;
      if (!license) continue;
      const normalized = String(license).replace(/[()]/g, "").split(" OR ")[0].trim();
      if (!ALLOWED.has(normalized)) {
        violations.push({ path, license: normalized });
      }
    }
  }
  return violations;
}

const workspaceLicenses = listPackageJsonDirs(packagesDir).map((p) => ({
  name: p,
  license: readLicenseField(p),
}));

for (const row of workspaceLicenses) {
  if (row.license && !ALLOWED.has(String(row.license))) {
    console.error(
      `check-licenses: workspace package has disallowed licence: ${row.name} (${row.license})`,
    );
    process.exit(1);
  }
}

const violations = depsFromLock();
if (violations.length > 0) {
  console.error("check-licenses: disallowed dependency licences:");
  for (const v of violations.slice(0, 20)) {
    console.error(`  ${v.path}: ${v.license}`);
  }
  if (violations.length > 20) {
    console.error(`  … and ${violations.length - 20} more`);
  }
  process.exit(1);
}

console.log("check-licenses: workspace and lockfile licences OK");
