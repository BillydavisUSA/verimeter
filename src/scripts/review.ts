import { readRevision, live } from "../shared/revision.js";
import { readEvidence } from "../shared/evidence.js";
import { ORIGIN, PORT, NETWORK, failure } from "../shared/config.js";
import express from "express";
import { join } from "node:path";
import { catalog } from "../server/data.js";

// The recorded run has no wallet or payment middleware. Only serve verified artifacts.
try {
  const revision = readRevision(
    process.argv.includes("--latest")
      ? "exports/revision.json"
      : "docs/revision.json",
  );
  const evidence = readEvidence("docs/evidence.json");
  const app = express().disable("x-powered-by");
  app.get("/", (_, res) => res.redirect("/ledger"));
  app.get("/ledger", (_, res) =>
    res.sendFile(join(process.cwd(), "src/server/ledger.html")),
  );
  app.get("/catalog", (_, res) =>
    res.json({ network: NETWORK, endpoints: catalog }),
  );
  app.get("/api/revision/check", async (_, res) => {
    res.set("Cache-Control", "no-store");
    try {
      await live(revision);
      res.json({ digest: revision.memo });
    } catch {
      res
        .status(502)
        .json({ error: "Unable to confirm all three transactions" });
    }
  });
  app.get("/api/receipts", (_, res) =>
    res.json({
      archive: true,
      revision,
      rows: [...evidence.rows].reverse(),
      chain: evidence.chain,
    }),
  );
  app
    .listen(PORT, "127.0.0.1", () =>
      console.log("Recorded testnet run · " + ORIGIN + "/ledger"),
    )
    .on("error", failure);
} catch (e) {
  failure(e);
}
