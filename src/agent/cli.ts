import { asOf, vintagePath } from "../shared/releases.js";
import { buy, quote, showQuote } from "./client.js";
import { Ledger, total } from "./ledger.js";
import { discover, csv, report, printRows } from "./output.js";
import { policy } from "./policy.js";
import { amount } from "../shared/money.js";
import { failure } from "../shared/config.js";

async function run() {
  const json = process.argv.includes("--json");
  const [cmd, ...args] = process.argv.slice(2).filter((a) => a !== "--json");
  if (cmd === "catalog") {
    await discover();
    return;
  }
  const db = new Ledger();
  try {
    if (cmd === "budget") {
      console.log(
        JSON.stringify(
          { policy: policy(), today_utc: db.summary(policy()) },
          null,
          2,
        ),
      );
      return;
    }
    if (cmd === "ledger") {
      const option = (key: string) =>
        args.includes(key) ? (args[args.indexOf(key) + 1] ?? "") : undefined;
      const limit = Number(
        option("--limit") ??
          (args.includes("--export") ? Number.MAX_SAFE_INTEGER : 20),
      );
      if (!Number.isSafeInteger(limit) || limit < 1)
        throw Error("Use a positive integer for --limit");
      const rows = db.rows(),
        selected = rows.slice(0, limit);
      switch (option("--export")) {
        case "csv":
          console.log(csv(selected));
          console.error("Total paid: " + amount(total(rows)) + " USDC");
          break;
        case "json":
          console.log(
            JSON.stringify(
              { total_usdc: amount(total(rows)), rows: selected },
              null,
              2,
            ),
          );
          break;
        case undefined:
          printRows(rows, limit);
          break;
        default:
          throw Error("Choose csv or json");
      }
      return;
    }
    if (cmd === "watch") {
      const params = asOf(args[0] ?? "");
      const ids = new Set(db.rows().map((r) => r.id));
      const result = await buy(db, vintagePath, params, policy(), true);
      if (!result.hash_verified) {
        process.exitCode = 1;
        console.error(result.reason);
        return;
      }
      const reused = ids.has(result.id);
      if (json) console.log(JSON.stringify({ reused, proof: result.proof }));
      else {
        console.log(
          reused
            ? "✓ Reused verified receipt · no new payment"
            : "✓ Purchased release",
        );
        report(result);
      }
      return;
    }
    if (!["quote", "buy"].includes(cmd) || !args[0])
      throw Error(
        "Use watch YYYY-MM-DD | catalog | quote <endpoint> | buy <endpoint> [--params k=v ...] | ledger [--limit N] [--export csv|json] | budget",
      );
    const [path, query] = args.shift()!.split("?");
    const params = new URLSearchParams(query);
    for (const value of args) {
      if (value === "--params") continue;
      const i = value.indexOf("=");
      if (i < 1) throw Error("Expected key=value");
      params.set(value.slice(0, i), value.slice(i + 1));
    }
    const defaults: Record<string, Record<string, string>> = {
      [vintagePath]: { region: "CN", year: "2024", release: "final" },
      "/v1/fx/rate": { base: "USD", quote: "CNY" },
      "/v1/fx/history": { base: "USD", quote: "CNY", days: "30" },
      "/v1/macro/gdp": { region: "CN", quarter: "2025Q4" },
    };
    const q = { ...defaults[path], ...Object.fromEntries(params) };
    if (cmd === "quote") showQuote(await quote(path, q));
    else {
      const r = await buy(db, path, q);
      if (json) {
        if (r.hash_verified) console.log(JSON.stringify(r.proof));
        else
          console.error(
            JSON.stringify({ status: r.status, reason: r.reason, id: r.id }),
          );
      } else report(r);
      if (!r.hash_verified) process.exitCode = 1;
    }
  } finally {
    db.db.close();
  }
}
run().catch(failure);
