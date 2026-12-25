import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const pkg = JSON.parse(read("package.json"));
const npmLock = JSON.parse(read("package-lock.json"));
const pnpmLock = read("pnpm-lock.yaml");

const minimum = { next: "16.5.3", react: "19.2.9", "react-dom": "19.2.9" };
const atLeast = (v, min) => v.localeCompare(min, "en", { numeric: true }) >= 0;

for (const [name, min] of Object.entries(minimum)) {
  test(`${name} 不低於 ${min}，兩份鎖檔一致`, () => {
    const version = pkg.dependencies[name];
    assert.match(version, /^\d+\.\d+\.\d+$/, "版本要寫死");
    assert.ok(atLeast(version, min), `目前是 ${version}`);
    assert.equal(npmLock.packages[""].dependencies[name], version);
    assert.equal(npmLock.packages[`node_modules/${name}`].version, version);
    const inPnpm = [...pnpmLock.matchAll(new RegExp(`^  ${name}@([^:(]+):`, "gm"))].map((m) => m[1]);
    assert.deepEqual([...new Set(inPnpm)], [version]);
  });
}
