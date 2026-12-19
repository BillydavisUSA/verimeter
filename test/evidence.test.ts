import test from "node:test";
import assert from "node:assert/strict";
import {
  canonical,
  hash,
  verify,
  validEnvelope,
  type Proof,
} from "../src/shared/proof.js";
import { readEvidence, validateRow } from "../src/shared/evidence.js";
import { matchTransfer } from "../src/shared/chain.js";
import { resolve, catalog } from "../src/server/data.js";
import { total } from "../src/agent/ledger.js";

const demo = readEvidence("docs/evidence.json");
test("Hash has a stable, independent reference vector", () => {
  assert.equal(
    canonical({ b: { y: 1, a: [2, 1] }, a: "三" }),
    '{"a":"三","b":{"a":[2,1],"y":1}}',
  );
  assert.equal(
    hash({}),
    "sha256:44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a",
  );
  assert.notEqual(hash([1, 2]), hash([2, 1]));
  assert.throws(() => hash({ a: NaN }));
});
test("Rebuild each paid envelope from the frozen source and check its actual Stellar transaction", () => {
  assert.equal(total(demo.rows), 1600000n);
  for (const [i, record] of demo.chain.entries()) {
    const r = demo.rows[i];
    assert.ok(validateRow(r));
    assert.deepEqual(resolve(r.endpoint, r.params), r.proof.envelope);
    assert.equal(r.price_usdc, catalog[i].price_usdc);
    assert.ok(matchTransfer(r.proof, record));
    assert.equal(
      matchTransfer(r.proof, { ...record, successful: false }),
      false,
    );
    assert.equal(
      matchTransfer(r.proof, {
        ...record,
        envelope_xdr: demo.chain[(i + 1) % 3].envelope_xdr,
      }),
      false,
    );
  }
});
for (const [name, mutate] of Object.entries({
  value: (p: Proof): unknown => (p.envelope.data.value = "6.6809"),
  rehash: (p: Proof): void => {
    p.envelope.data.value = "6.6809";
    p.envelope.provenance.data_hash = hash(p.envelope.data);
  },
  attribution: (p: Proof): unknown =>
    (p.envelope.provenance.source_name = "Edited"),
  time: (p: Proof): unknown => (p.envelope.provenance.as_of = "2026-12-10"),
  price: (p: Proof): unknown => (p.price_usdc = "0.02"),
  endpoint: (p: Proof): unknown => (p.endpoint = "/v1/fx/history"),
  query: (p: Proof): unknown => (p.params.base = "CNY"),
  seller: (p: Proof): unknown => (p.payee = p.payer),
  buyer: (p: Proof): unknown => (p.payer = p.payee),
  transaction: (p: Proof): unknown => (p.tx_hash = demo.chain[1].hash),
  signature: (p: Proof): unknown => (p.signature = p.quote_sig),
  salt: (p: Proof): unknown => (p.salt = ""),
})) {
  test("Detect edited " + name, () => {
    const copy = structuredClone(demo.rows[0].proof!);
    mutate(copy);
    assert.equal(verify(copy), false);
  });
}
test("Missing provenance fails closed", () => {
  const r = structuredClone(demo.rows[0].proof!);
  Reflect.deleteProperty(r.envelope, "provenance");
  assert.equal(validEnvelope(r.envelope), false);
  assert.equal(verify(r), false);
});
test("FX history excludes non-reporting days and rejects missing observations", () => {
  const fx = { base: "USD", quote: "CNY" };
  const data = resolve("/v1/fx/history", { ...fx, days: "30" }).data;
  const series = data.series as Array<{ date: string; value: string }>;
  assert.equal(series.length, 30);
  assert.equal(series[0].date, "2026-10-29");
  assert.equal(series.at(-1)!.value, "6.6808");
  assert.equal(
    series.some((d) => d.date === "2026-11-26"),
    false,
  );
  assert.throws(() => resolve("/v1/fx/rate", { ...fx, date: "2026-11-26" }));
  assert.throws(() => resolve("/v1/fx/history", { ...fx, days: "91" }));
  assert.throws(() =>
    resolve("/v1/macro/gdp", { region: "CN", quarter: "2025Q3" }),
  );
});
