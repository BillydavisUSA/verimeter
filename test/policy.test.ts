import test from "node:test";
import assert from "node:assert/strict";
import { Keypair } from "@stellar/stellar-sdk";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { policy, check, type Quote } from "../src/agent/policy.js";
import { units, amount } from "../src/shared/money.js";
import { offer } from "../src/shared/proof.js";
import { NETWORK, CONTRACT, ORIGIN } from "../src/shared/config.js";
import { Ledger, total } from "../src/agent/ledger.js";
import { csv } from "../src/agent/output.js";
import { resolve } from "../src/server/data.js";
import { buy } from "../src/agent/client.js";
const key = Keypair.random(),
  payee = key.publicKey(),
  payer = Keypair.random().publicKey();
const path = "/v1/fx/rate",
  params = { base: "USD", quote: "CNY" };
function quoted(): Quote {
  const { claim, quote_sig } = offer(key, params, resolve(path, params));
  return {
    claim,
    quote_sig,
    provenance: "sha256-v1",
    required: {
      x402Version: 2,
      resource: { url: ORIGIN + path },
      accepts: [
        {
          scheme: "exact",
          network: NETWORK,
          asset: CONTRACT,
          payTo: payee,
          amount: "100000",
          maxTimeoutSeconds: 180,
          extra: { areFeesSponsored: true },
        },
      ],
    },
  };
}
test("Decimal amounts stay exact to seven places", () => {
  for (const s of ["0.01", "0.10", "0.0000001", "1.01", "999999999999.9999999"])
    assert.equal(amount(units(s)), s);
  for (const s of ["-1", "0.00000001", "1e3", "1.", "NaN", "+1", "00.1"])
    assert.throws(() => units(s));
  assert.equal(units("0.01") + units("0.05") + units("0.10"), 1600000n);
});
test("Daily cap is inclusive to the last stroop", () => {
  assert.equal(check(quoted(), policy(), units("0.99"), payee), null);
  assert.equal(
    check(quoted(), policy(), units("0.9900001"), payee),
    "Daily budget exceeded",
  );
});
for (const [name, mutate] of Object.entries({
  network: (q: Quote): unknown =>
    (q.required.accepts[0].network = "wrong:test"),
  asset: (q: Quote): unknown => (q.required.accepts[0].asset = "other"),
  recipient: (q: Quote): unknown => (q.required.accepts[0].payTo = payer),
  amount: (q: Quote): unknown => (q.required.accepts[0].amount = "99999"),
  timeout: (q: Quote): unknown =>
    (q.required.accepts[0].maxTimeoutSeconds = 181),
  sponsorship: (q: Quote): unknown =>
    (q.required.accepts[0].extra = { areFeesSponsored: false }),
  provenance: (q: Quote): unknown => (q.provenance = null),
  params: (q: Quote): unknown => (q.claim.params = { ...params, quote: "EUR" }),
  quote: (q: Quote): unknown => (q.quote_sig = ""),
  resource: (q: Quote): unknown =>
    (q.required.resource.url = ORIGIN + "/other"),
  multiple: (q: Quote): unknown =>
    q.required.accepts.push(q.required.accepts[0]),
  version: (q: Quote): unknown => (q.required.x402Version = 1),
})) {
  test("Deny changed " + name + " before signing", () => {
    const q = quoted();
    mutate(q);
    assert.ok(check(q, policy(), 0n, payee));
  });
}
test("Price ceiling and global policy are independent", () => {
  for (const change of [
    { max_per_call_usdc: "0.009" },
    { price_caps_usdc: { [path]: "0.009" } },
    { allowed_endpoints: [] },
    { allowed_assets: [] },
    { allowed_networks: [] },
  ]) {
    assert.ok(check(quoted(), { ...policy(), ...change }, 0n, payee));
  }
});
test("Two connections cannot spend the same reservation", () => {
  const dir = mkdtempSync(join(tmpdir(), "verimeter-"));
  const a = new Ledger(join(dir, "a.db")),
    b = new Ledger(join(dir, "a.db"));
  try {
    const p = { ...policy(), daily_cap_usdc: "0.01" };
    const first = a.reserve(quoted(), p, payer, payee);
    assert.equal(first.status, "pending");
    const denied = b.reserve(quoted(), p, payer, payee);
    assert.equal(denied.status, "rejected");
    assert.equal(denied.tx_hash, null);
    assert.equal(total(a.rows()), 0n);
    assert.equal(b.summary(p).remaining, "0.00");
    a.finish(first, { status: "rejected", reason: "Stopped before send" });
    assert.equal(b.summary(p).remaining, "0.01");
    assert.throws(() => a.finish(first, { status: "paid" }));
  } finally {
    a.db.close();
    b.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test("Unknown endpoints are recorded without any HTTP call", async () => {
  process.env.VM_BUYER = Keypair.random().secret();
  process.env.VM_SELLER = key.secret();
  const db = new Ledger(":memory:");
  try {
    const row = await buy(db, "=unlisted", {});
    assert.equal(row.reason, "Endpoint outside allowlist");
    assert.equal(row.tx_hash, null);
    assert.equal(db.rows().length, 1);
    assert.ok(csv([row]).includes("'=unlisted"));
  } finally {
    db.db.close();
  }
});
