import { canonical } from "../shared/proof.js";
import { validateRow } from "../shared/evidence.js";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { units, amount } from "../shared/money.js";
import { type Params, type Proof } from "../shared/proof.js";
import { type Quote, type Policy, check } from "./policy.js";
export type Row = {
  id: string;
  ts: string;
  endpoint: string;
  params: Params;
  price_usdc: string;
  payer: string;
  payee: string;
  status: "paid" | "rejected" | "pending";
  reason: string | null;
  hash_verified: boolean;
  tx_hash: string | null;
  data_hash: string | null;
  source_name: string | null;
  as_of: string | null;
  proof?: Proof;
};
export function total(rows: Row[], status: Row["status"] = "paid") {
  return rows.reduce(
    (sum, r) => (r.status === status ? sum + units(r.price_usdc) : sum),
    0n,
  );
}
export class Ledger {
  db: DatabaseSync;
  constructor(path = "receipts.db") {
    this.db = new DatabaseSync(path);
    this.db.exec(
      "PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY, tx TEXT UNIQUE, body TEXT NOT NULL)",
    );
  }
  rows(): Row[] {
    return this.db
      .prepare("SELECT body FROM receipts ORDER BY rowid DESC")
      .all()
      .map((r) => JSON.parse(String(r.body)));
  }
  today() {
    const day = new Date().toISOString().slice(0, 10);
    const rows = this.rows().filter((r) => r.ts.startsWith(day));
    const paid = total(rows),
      pending = total(rows, "pending");
    return { paid, pending, used: paid + pending };
  }
  private insert(
    endpoint: string,
    params: Params,
    payer: string,
    payee: string,
    price_usdc: string,
    reason: string | null,
  ) {
    const row: Row = {
      id: randomUUID(),
      ts: new Date().toISOString(),
      endpoint,
      params,
      payer,
      payee,
      price_usdc,
      status: reason ? "rejected" : "pending",
      reason,
      hash_verified: false,
      tx_hash: null,
      data_hash: null,
      source_name: null,
      as_of: null,
    };
    this.db
      .prepare("INSERT INTO receipts(id,body) VALUES(?,?)")
      .run(row.id, JSON.stringify(row));
    return row;
  }
  reject(
    endpoint: string,
    params: Params,
    payer: string,
    payee: string,
    reason: string,
  ) {
    return this.insert(endpoint, params, payer, payee, "0.00", reason);
  }
  reserve(q: Quote, p: Policy, payer: string, payee: string, reuse = false) {
    // Cross-process lock covers both the UTC budget check and the reservation.
    this.db.exec("BEGIN IMMEDIATE");
    try {
      let reason = check(q, p, this.today().used, payee);
      if (reuse && (!reason || reason === "Daily budget exceeded")) {
        // Validate the free quote even with zero remaining budget. Reuse never authorizes a transfer.

        const same = this.rows().filter(
          (r) =>
            r.payer === payer &&
            r.payee === payee &&
            r.endpoint === q.claim.endpoint &&
            canonical(r.params) === canonical(q.claim.params),
        );
        const hit = same.find(
          (r) =>
            validateRow(r) &&
            r.proof.commitment === q.claim.commitment &&
            r.price_usdc === q.claim.price_usdc,
        );
        if (hit) {
          this.db.exec("COMMIT");
          return hit;
        }
        if (same.some((r) => r.status === "pending"))
          reason = "Previous payment still pending";
      }
      const c = q.claim;
      const row = this.insert(
        c.endpoint,
        c.params,
        payer,
        payee,
        c.price_usdc,
        reason,
      );
      this.db.exec("COMMIT");
      return row;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  finish(row: Row, patch: Partial<Row>) {
    const result = { ...row, ...patch };
    const update = this.db
      .prepare(
        "UPDATE receipts SET tx=?,body=? WHERE id=? AND json_extract(body,'$.status')='pending'",
      )
      .run(result.tx_hash, JSON.stringify(result), row.id);
    if (update.changes !== 1) throw Error("Receipt already closed");
    return result;
  }
  summary(p: Policy) {
    const { used, paid, pending } = this.today();
    return {
      paid: amount(paid),
      pending: amount(pending),
      remaining: amount(units(p.daily_cap_usdc) - used),
      cap: p.daily_cap_usdc,
    };
  }
}
