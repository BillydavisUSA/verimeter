import test from "node:test";
import assert from "node:assert/strict";
import { Ledger } from "../src/agent/ledger.js";
import { policy, type Quote } from "../src/agent/policy.js";
import { asOf, vintagePath } from "../src/shared/releases.js";
import {
  readRevision,
  verifyRevision,
  type Revision,
} from "../src/shared/revision.js";
import { hash } from "../src/shared/proof.js";
import { resolve } from "../src/server/data.js";
import { ORIGIN, NETWORK, CONTRACT } from "../src/shared/config.js";
const { proofs } = readRevision().bundle;
const { payer, payee } = proofs[0];
function quote(i = 0): Quote {
  const { endpoint, params, price_usdc, commitment, quote_sig } = proofs[i];
  return {
    claim: { endpoint, params, price_usdc, commitment, payee },
    quote_sig,
    provenance: "sha256-v1",
    required: {
      x402Version: 2,
      resource: {
        url: ORIGIN + endpoint,
        description: "",
        mimeType: "application/json",
      },
      accepts: [
        {
          asset: CONTRACT,
          scheme: "exact",
          network: NETWORK,
          payTo: payee,
          amount: "400000",
          extra: { areFeesSponsored: true },
          maxTimeoutSeconds: 180,
        },
      ],
    },
  };
}
test("Publication date is inclusive with no future release leakage", () => {
  for (const d of ["2025-01-17", "2025-02-29", "2025-13-01", "2025-6-4", ""])
    assert.throws(() => asOf(d));
  for (const d of ["2025-01-18", "2025-06-30", "2025-12-25"])
    assert.equal(asOf(d).release, "preliminary");
  assert.equal(asOf("2025-12-26").release, "final");
  assert.throws(() =>
    resolve(vintagePath, { region: "CN", year: "2024", release: "updated" }),
  );
  assert.throws(() => resolve(vintagePath, { region: "CN", year: "2024" }));
});
test("Only nominal GDP changed by 1018 hundred million yuan", () => {
  const [a, b] = proofs.map((p) => p.envelope.data);
  assert.equal(BigInt(String(a.value)) - BigInt(String(b.value)), 1018n);
  assert.equal(a.real_yoy_pct, b.real_yoy_pct);
});
const edits: Record<string, (r: Revision) => void> = {
  "substituted GDP and recomputed hashes": (r) => {
    let e = r.bundle.proofs[0].envelope;
    e.data.value = "1349085";
    e.provenance.data_hash = hash(e.data);
    r.memo = hash(r.bundle);
  },
  "swapped releases": (r) => r.bundle.proofs.reverse(),
  "changed source": (r) =>
    (r.bundle.proofs[1].envelope.provenance.source_url += "?edit"),
  "duplicated payment": (r) => (r.transfers[1] = r.transfers[0]),
  "fake digest": (r) => (r.memo = hash("zero")),
  "premature anchor": (r) => (r.anchor.ledger = r.transfers[1].ledger),
  "replaced anchor": (r) => (r.anchor = r.transfers[1]),
  "unsigned anchor": (r) => {
    const bytes = Buffer.from(r.anchor.envelope_xdr, "base64");
    bytes[bytes.length - 1] ^= 1;
    r.anchor.envelope_xdr = bytes.toString("base64");
  },
  "failed transfer": (r) => (r.transfers[1].successful = false),
};
for (const [label, edit] of Object.entries(edits))
  test("Reject " + label, () => {
    const r = readRevision();
    edit(r);
    assert.throws(() => verifyRevision(r));
  });
test("Identical verified purchase survives a zero budget, but changed terms and unsigned quotes do not", () => {
  const db = new Ledger(":memory:"),
    p = policy(),
    q = quote(),
    proof = proofs[0];
  const row = db.reserve(q, p, payer, payee, true);
  assert.equal(row.status, "pending");
  assert.equal(
    db.reserve(q, p, payer, payee, true).reason,
    "Previous payment still pending",
  );
  const { data_hash, as_of, source_name } = proof.envelope.provenance;
  db.finish(row, {
    status: "paid",
    tx_hash: proof.tx_hash,
    proof,
    data_hash,
    as_of,
    source_name,
    hash_verified: true,
  });
  p.daily_cap_usdc = "0.00";
  assert.equal(db.reserve(q, p, payer, payee, true).id, row.id);
  assert.equal(
    db.reserve(quote(1), p, payer, payee, true).reason,
    "Daily budget exceeded",
  );
  assert.equal(
    db.reserve({ ...q, quote_sig: "" }, p, payer, payee, true).reason,
    "Seller quote signature invalid",
  );
  assert.equal(db.reserve(q, p, "different", payee, true).status, "rejected");
  assert.equal(db.reserve(q, p, payer, payee).status, "rejected");
  p.allowed_endpoints = [];
  assert.equal(
    db.reserve(q, p, payer, payee, true).reason,
    "Endpoint outside allowlist",
  );
  assert.equal(db.today().used, 400000n);
  db.db.close();
});
