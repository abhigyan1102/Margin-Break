import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { execPath, stdout } from "node:process";

const workspace = realpathSync(join(import.meta.dirname, ".."));
const scratch = mkdtempSync(join(tmpdir(), "marginbreak-sdk-smoke-"));
try {
  const consumer = join(realpathSync(scratch), "consumer");
  assert.ok(!consumer.startsWith(workspace + sep));
  mkdirSync(consumer);

  execFileSync(
    "pnpm",
    ["--filter", "@marginbreak/sdk", "pack", "--pack-destination", scratch],
    { cwd: workspace, stdio: "inherit" },
  );
  const artifacts = readdirSync(scratch).filter((name) =>
    name.endsWith(".tgz"),
  );
  assert.equal(artifacts.length, 1);
  const tarball = join(scratch, artifacts[0]);
  const entries = execFileSync("tar", ["-tzf", tarball], { encoding: "utf8" })
    .trim()
    .split("\n");
  const metadata = [
    "package/package.json",
    "package/LICENSE",
    "package/README.md",
    "package/docs/controlled-twin.ts",
  ];
  const files = new Set(entries);
  for (const name of [...metadata, "package/dist/index.d.ts"]) {
    assert.ok(files.has(name), "Missing " + name);
  }
  for (const entry of entries) {
    if (metadata.includes(entry)) continue;
    assert.match(entry, /^package\/dist\/(?:[\w-]+\/)*[\w-]+\.(js|d\.ts)$/);
    const counterpart = entry.endsWith(".js")
      ? entry.replace(/\.js$/, ".d.ts")
      : entry.replace(/\.d\.ts$/, ".js");
    assert.ok(files.has(counterpart), "Missing " + counterpart);
  }
  stdout.write(`Tarball verified (${entries.length} files)\n`);

  writeFileSync(
    join(consumer, "package.json"),
    JSON.stringify({
      name: "external-sdk-smoke",
      private: true,
      type: "module",
    }),
  );
  execFileSync("pnpm", ["add", "--offline", "--ignore-scripts", tarball], {
    cwd: consumer,
    stdio: "inherit",
  });
  const installed = realpathSync(
    join(consumer, "node_modules/@marginbreak/sdk"),
  );
  assert.ok(
    installed.startsWith(consumer + sep),
    "SDK resolves outside consumer",
  );
  assert.deepEqual(
    readFileSync(join(installed, "LICENSE")),
    readFileSync(join(workspace, "LICENSE")),
  );
  copyFileSync(
    join(installed, "docs/controlled-twin.ts"),
    join(consumer, "controlled-twin.ts"),
  );
  copyFileSync(
    join(workspace, "scripts/sdk-consumer-guards.ts"),
    join(consumer, "guards.ts"),
  );
  writeFileSync(
    join(consumer, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        module: "NodeNext",
        strict: true,
        types: [],
        noEmitOnError: true,
        outDir: "dist",
      },
      include: ["*.ts"],
    }),
  );
  execFileSync(
    execPath,
    [join(workspace, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.json"],
    { cwd: consumer, stdio: "inherit" },
  );
  stdout.write("External TypeScript import and emit passed\n");
  const [json, failClosed, ...rest] = execFileSync(
    execPath,
    ["dist/guards.js"],
    {
      cwd: consumer,
      encoding: "utf8",
    },
  )
    .trim()
    .split("\n");
  const output = JSON.parse(json);
  assert.equal(output.origin, "replayed");
  assert.equal(output.status, "diverged");
  assert.deepEqual(output.source, {
    reference: "controlled",
    twin: "hypothetical",
    exactParity: false,
    atomic: false,
  });
  assert.equal(output.startingCushionQuoteLots, "53920");
  assert.equal(output.referenceFirstBreachBps, -600);
  assert.equal(output.referencePreviousCushionQuoteLots, "0");
  assert.equal(output.twinFinalCushionQuoteLots, "53920");
  assert.deepEqual(
    output.topUps.map(
      ({ leg, origin, source, status, minimumTopUpQuoteLots }) => [
        leg,
        origin,
        source,
        status,
        minimumTopUpQuoteLots,
      ],
    ),
    [
      ["reference", "replayed", "controlled", "feasible", "92320"],
      ["twin", "replayed", "hypothetical", "feasible", "6080"],
    ],
  );
  assert.equal(
    failClosed,
    "Invalid authority and noncanonical replay rejected",
  );
  assert.deepEqual(rest, []);
  stdout.write(`${json}\n${failClosed}\n`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
