import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const rootFiles = ["_headers", "index.html", "OFL-Instrument-Sans.txt"];
const expectedAssets = [
  /^index-[\w-]+\.css$/,
  /^index-[\w-]+\.js$/,
  /^instrument-sans-[\w-]+\.woff2$/,
  /^collateral-study-[\w-]+\.jpg$/,
  /^marginbreak-[\w-]+\.png$/,
];

export function webOutput(root) {
  const entries = readdirSync(root, { withFileTypes: true });
  assert.deepEqual(
    entries.map(({ name }) => name).sort(),
    [...rootFiles, "assets"].sort(),
    "Unexpected web output path",
  );
  for (const entry of entries) {
    assert.ok(entry.name === "assets" ? entry.isDirectory() : entry.isFile());
  }
  const assets = readdirSync(join(root, "assets"), { withFileTypes: true });
  assert.equal(assets.length, expectedAssets.length);
  for (const pattern of expectedAssets) {
    assert.equal(
      assets.filter((entry) => entry.isFile() && pattern.test(entry.name))
        .length,
      1,
    );
  }
  const files = new Map(
    [...rootFiles, ...assets.map(({ name }) => `assets/${name}`)]
      .sort()
      .map((path) => [path, readFileSync(join(root, path))]),
  );
  for (const [path, bytes] of files) {
    if (!/\.(html|js|css)$/.test(path)) continue;
    const text = bytes.toString("utf8");
    assert.ok(
      !/\/\/[#@]\s*sourceMappingURL|\/\*#\s*sourceMappingURL/.test(text),
      `Source map reference in ${path}`,
    );
    assert.ok(
      !/-----BEGIN [A-Z ]+PRIVATE KEY-----/.test(text),
      `Private key marker in ${path}`,
    );
    assert.ok(
      !/(["'])([1-9A-HJ-NP-Za-km-z]{32,44})\1/.test(text),
      `Address-shaped literal in ${path}`,
    );
  }
  const html = files.get("index.html").toString("utf8");
  const metaCsp = html.match(
    /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/,
  )?.[1];
  assert.ok(metaCsp, "Missing CSP meta policy");
  assert.match(html, /<meta name="referrer" content="no-referrer"\s*\/?>/);
  const headers = {
    "Content-Security-Policy": metaCsp + "; frame-ancestors 'none'",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
  };
  assert.equal(
    files.get("_headers").toString("utf8").trimEnd(),
    [
      "/*",
      ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`),
    ].join("\n"),
    "Static-host headers must match the page policy and framing rules",
  );
  return { files, headers };
}
