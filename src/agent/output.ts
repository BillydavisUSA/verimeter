import { ORIGIN } from "../shared/config.js";
import { amount } from "../shared/money.js";
import { total, type Row } from "./ledger.js";
import { showPaid } from "./client.js";
export async function discover() {
  const r = await fetch(ORIGIN + "/catalog", {
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!r.ok) throw Error("Catalog unavailable");
  const { endpoints } = (await r.json()) as {
    endpoints: Array<{
      path: string;
      price_usdc: string;
      params: Record<string, string>;
      source_name: string;
    }>;
  };
  console.log(
    "ENDPOINT             USDC    PARAMETERS                        SOURCE",
  );
  for (const e of endpoints)
    console.log(
      e.path.padEnd(21) +
        e.price_usdc.padEnd(8) +
        new URLSearchParams(e.params).toString().padEnd(34) +
        e.source_name,
    );
  return endpoints;
}
export function report(r: Row) {
  if (r.status !== "paid") {
    console.log(
      (r.status === "pending" ? "! Pending · " : "✗ Rejected · ") + r.reason,
    );
    return;
  }
  const data = r.proof?.envelope?.data;
  console.log(
    (r.hash_verified ? "✓ " : "! ") +
      r.endpoint +
      " · " +
      r.price_usdc +
      " USDC · " +
      r.source_name +
      " · " +
      r.as_of,
  );
  if (r.hash_verified && data) {
    if (Array.isArray(data.series))
      console.log(
        data.series.length +
          " published observations · " +
          data.series[0].date +
          " → " +
          data.series.at(-1).date,
      );
    else console.log(JSON.stringify(data));
  }
  showPaid(r);
}
export function printRows(rows: Row[], limit = 20) {
  console.log(
    "UTC                       ENDPOINT            STATUS       QUOTED USDC    TRANSACTION",
  );
  for (const r of rows.slice(0, limit))
    console.log(
      r.ts +
        "  " +
        r.endpoint.padEnd(20) +
        r.status.padEnd(12) +
        r.price_usdc.padStart(11) +
        "    " +
        (r.tx_hash?.slice(0, 12) ?? r.reason ?? "—"),
    );
  console.log(
    "Total paid: " +
      amount(total(rows)) +
      " USDC · " +
      rows.length +
      " attempts",
  );
}
export function csv(rows: Row[]) {
  const fields = [
    "id",
    "ts",
    "endpoint",
    "params",
    "price_usdc",
    "tx_hash",
    "payer",
    "payee",
    "data_hash",
    "hash_verified",
    "source_name",
    "as_of",
    "status",
    "reason",
  ] as const;
  const escape = (v: unknown) => {
    let t = typeof v === "object" && v ? JSON.stringify(v) : String(v ?? "");
    if (/^[\s=+@-]/.test(t)) t = "'" + t;
    return '"' + t.replaceAll('"', '""') + '"';
  };
  return [
    fields.join(","),
    ...rows.map((r) => fields.map((k) => escape(r[k])).join(",")),
  ].join("\r\n");
}
