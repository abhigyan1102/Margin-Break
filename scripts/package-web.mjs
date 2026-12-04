import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { argv, env, stdout, version } from "node:process";
import { gzipSync } from "node:zlib";
import { webOutput } from "./web-output.mjs";

const output = argv[2] ?? "release-candidate";
const occupied = `Release output already exists at ${output}. Choose a new path.`;
if (lstatSync(output, { throwIfNoEntry: false })) throw new Error(occupied);

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const assertClean = () =>
  assert.equal(
    git("status", "--porcelain"),
    "",
    "Package a clean committed checkout",
  );
assertClean();
const commit = git("rev-parse", "HEAD");
assert.equal(
  commit,
  env.RELEASE_SHA ?? commit,
  "Checkout differs from requested release SHA",
);
execFileSync("pnpm", ["build"], { stdio: "inherit" });
assertClean();
assert.equal(git("rev-parse", "HEAD"), commit, "Checkout changed during build");
const { files } = webOutput("apps/web/dist");
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const assets = Array.from(files, ([name, bytes]) => ({
  path: `web/${name}`,
  bytes: bytes.length,
  gzipBytes: gzipSync(bytes).length,
  sha256: hash(bytes),
}));
const manifest =
  JSON.stringify({ version: 1, commit, node: version, assets }, null, 2) + "\n";
try {
  mkdirSync(output);
} catch (error) {
  if (error?.code === "EEXIST") throw new Error(occupied, { cause: error });
  throw error;
}
for (const [name, bytes] of files) {
  const path = join(output, "web", name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
}
writeFileSync(join(output, "manifest.json"), manifest);
writeFileSync(
  join(output, "SHA256SUMS"),
  [
    ...assets.map(({ path, sha256 }) => `${sha256}  ${path}`),
    `${hash(manifest)}  manifest.json`,
    "",
  ].join("\n"),
);
stdout.write(manifest);
