import { readRevision } from "../shared/revision.js";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readEvidence } from "../shared/evidence.js";
import { failure } from "../shared/config.js";
try {
  const run = readEvidence(process.argv[2] || "docs/evidence.json");
  const packet = JSON.stringify({
    archive: true,
    revision: readRevision(process.argv[3] || "docs/revision.json"),
    rows: [...run.rows].reverse(),
  }).replaceAll("<", "\\u003c");
  const page = readFileSync("src/server/ledger.html", "utf8");
  const marker =
    /<script id="archive" type="application\/json">\s*null\s*<\/script>/;
  if (!marker.test(page)) throw Error("Unexpected page template");
  const output = page.replace(marker, (tag) =>
    tag.replace("null", () => packet),
  );
  mkdirSync("exports", { recursive: true });
  writeFileSync("exports/VeriMeter-Ledger.html", output);
  console.log("✓ exports/VeriMeter-Ledger.html");
} catch (e) {
  failure(e);
}
