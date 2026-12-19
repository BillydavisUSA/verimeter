import { setup } from "./accounts.js";
import { start } from "../server/listen.js";
import { NETWORK, ORIGIN, wallet, failure } from "../shared/config.js";
import { buy, quote, showQuote } from "../agent/client.js";
import { Ledger, total, type Row } from "../agent/ledger.js";
import { discover, report, printRows } from "../agent/output.js";
import { policy } from "../agent/policy.js";
import { confirm } from "../shared/chain.js";
import { units } from "../shared/money.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

async function demo() {
  await setup();
  const running = await fetch(ORIGIN + "/health", {
    redirect: "error",
    signal: AbortSignal.timeout(2000),
  }).catch(() => null);
  const server = running ? null : await start();
  const db = new Ledger();
  let success = false;
  try {
    const health = (await (
      running ?? (await fetch(ORIGIN + "/health"))
    ).json()) as Record<string, string>;
    if (
      health.network !== NETWORK ||
      health.payee !== wallet("SELLER").publicKey()
    )
      throw Error("Different server on demo port");
    const menu = await discover();
    const paths = ["/v1/fx/rate", "/v1/fx/history", "/v1/macro/gdp"];
    const entries = menu.filter((item) => paths.includes(item.path));
    if (entries.map((e) => e.path).join() !== paths.join())
      throw Error("Unexpected catalog");
    showQuote(await quote(entries[0].path, entries[0].params));
    const rows: Row[] = [],
      chain = [];
    for (const item of entries) {
      console.log("\nRequesting " + item.path + " …");
      const row = await buy(db, item.path, item.params);
      report(row);
      if (row.status !== "paid" || !row.hash_verified || !row.proof)
        throw Error(
          "Stopped. Inspect npm run agent -- ledger before retrying.",
        );
      rows.push(row);
      const proof = row.proof;
      const record = await confirm(proof).catch(async () => {
        await delay(4000);
        return confirm(proof);
      });
      chain.push(record);
      console.log("✓ Confirmed transfer · ledger " + record.ledger);
    }
    // Tighten only this request. Never raise the persistent cap.
    const denied = await buy(db, entries[0].path, entries[0].params, {
      ...policy(),
      daily_cap_usdc: "0.00",
    });
    report(denied);
    if (
      denied.status !== "rejected" ||
      denied.tx_hash ||
      denied.reason !== "Daily budget exceeded" ||
      total(rows) !== units("0.16")
    )
      throw Error("Unexpected demo result");
    rows.push(denied);
    printRows(rows);
    mkdirSync("exports", { recursive: true });
    writeFileSync(
      "exports/latest.json",
      JSON.stringify(
        { network: NETWORK, facilitator: health.facilitator, rows, chain },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "✓ Evidence saved in exports/latest.json\nLedger: " + ORIGIN + "/ledger",
    );
    success = true;
    if (server && !process.argv.includes("--once"))
      console.log("Press Ctrl+C to stop the API.");
  } finally {
    db.db.close();
    if (!success || process.argv.includes("--once")) server?.close();
  }
}
demo().catch(failure);
