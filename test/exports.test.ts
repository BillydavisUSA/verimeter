import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";
import { readEvidence } from "../src/shared/evidence.js";
import { resolve } from "../src/server/data.js";
test("README example matches the served answer exactly", () => {
  const example = readFileSync("README.md", "utf8")
    .split("\x60\x60\x60json")[1]
    .split("\x60\x60\x60")[0];
  assert.deepEqual(
    JSON.parse(example),
    resolve("/v1/fx/rate", { base: "USD", quote: "CNY" }),
  );
});
test("Offline viewer carries the four captured records and executable browser code", () => {
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "src/scripts/snapshot.ts"],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  const html = readFileSync("exports/VeriMeter-Ledger.html", "utf8");
  const data = JSON.parse(
    html.split('type="application/json">')[1].split("</script>")[0],
  );
  assert.equal(data.archive, true);
  assert.deepEqual(
    data.rows,
    readEvidence("docs/evidence.json").rows.reverse(),
  );
  const script = html.split("<script>")[1].split("</script>")[0];
  assert.doesNotThrow(() => new Script(script));
});
test("Receipt-based research note reproduces the included Markdown", () => {
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "src/scripts/brief.ts"],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout.trim(),
    readFileSync("docs/BRIEF.md", "utf8").replaceAll("\r\n", "\n").trim(),
  );
});
