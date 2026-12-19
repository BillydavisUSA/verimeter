import test, { before, after } from "node:test";
import { type Server } from "node:http";
import { once } from "node:events";
import assert from "node:assert/strict";
import { Keypair } from "@stellar/stellar-sdk";
import {
  decodePaymentRequiredHeader,
  encodePaymentSignatureHeader,
} from "@x402/core/http";
import { type FacilitatorClient } from "@x402/core/server";
import { createApp } from "../src/server/app.js";
import { catalog } from "../src/server/data.js";
import { CONTRACT, NETWORK } from "../src/shared/config.js";
import { units } from "../src/shared/money.js";
import { validQuote } from "../src/shared/proof.js";

let server: Server,
  base: string,
  settles = 0,
  verifies = 0;
const seller = Keypair.random();
const rejectionOnly: FacilitatorClient = {
  getSupported: async () => ({
    kinds: [
      {
        x402Version: 2,
        scheme: "exact",
        network: NETWORK,
        extra: { areFeesSponsored: true },
      },
    ],
    extensions: [],
    signers: {},
  }),
  verify: async () => {
    verifies++;
    return { isValid: false, invalidReason: "expired_authorization" };
  },
  settle: async () => {
    settles++;
    throw Error("Must never settle in negative tests");
  },
};
before(async () => {
  const app = await createApp(
    seller,
    { name: "negative tests", client: rejectionOnly },
    () => ({ rows: [] }),
  );
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  base = "http://127.0.0.1:" + address.port;
});
after(() => server.close());
const url = (i: number) =>
  base + catalog[i].path + "?" + new URLSearchParams(catalog[i].params);
test("Health, catalog, receipts and viewer are free", async () => {
  for (const path of ["/health", "/catalog", "/api/receipts", "/ledger"])
    assert.equal((await fetch(base + path)).status, 200);
  const json = (await (await fetch(base + "/catalog")).json()) as {
    endpoints: typeof catalog;
  };
  assert.equal(json.endpoints.length, 4);
  assert.deepEqual(
    json.endpoints.map((p) => p.price_usdc),
    ["0.01", "0.05", "0.10", "0.04"],
  );
  assert.ok(
    json.endpoints.every(
      (p) => p.discovery.bazaar.schema && p.discovery.bazaar.info,
    ),
  );
});
for (const [i, p] of catalog.entries()) {
  test("Official 402 matches catalog " + p.path, async () => {
    const r = await fetch(url(i));
    assert.equal(r.status, 402);
    const required = decodePaymentRequiredHeader(
      r.headers.get("payment-required")!,
    );
    const [a] = required.accepts;
    assert.equal(required.x402Version, 2);
    assert.equal(a.amount, String(units(p.price_usdc)));
    assert.equal(a.asset, CONTRACT);
    assert.equal(a.network, NETWORK);
    assert.equal(a.payTo, seller.publicKey());
    assert.ok(
      validQuote(
        {
          endpoint: p.path,
          price_usdc: p.price_usdc,
          params: p.params,
          payee: a.payTo,
          commitment: r.headers.get("VM-Commitment")!,
        },
        r.headers.get("VM-Quote")!,
      ),
    );
    assert.equal(r.headers.get("VM-Salt"), null);
    assert.equal(r.headers.get("payment-response"), null);
    assert.deepEqual(await r.json(), { error: "Payment required" });
  });
}
test("Missing data, duplicate parameters and changed commitments fail before verification", async () => {
  assert.equal((await fetch(url(0) + "&base=USD")).status, 400);
  assert.equal((await fetch(url(0) + "&date=2026-11-26")).status, 400);
  assert.equal(
    (await fetch(url(0), { headers: { "VM-Commitment": "changed" } })).status,
    409,
  );
  assert.equal((await fetch(url(0), { method: "HEAD" })).status, 405);
  assert.equal(verifies, 0);
});
test("Mismatched terms and facilitator refusal never disclose data", async () => {
  const r = await fetch(url(0));
  const q = decodePaymentRequiredHeader(r.headers.get("payment-required")!);
  for (const changes of [{ amount: "1" }, { asset: "unknown" }, {}]) {
    const signature = encodePaymentSignatureHeader({
      x402Version: 2,
      resource: q.resource,
      accepted: { ...q.accepts[0], ...changes },
      payload: {},
    });
    const res = await fetch(url(0), {
      headers: { "PAYMENT-SIGNATURE": signature },
    });
    assert.equal(res.status, 402);
    const body = await res.text();
    assert.doesNotMatch(body, /6\.6808|stack|source_name/);
    assert.match(body, /error/i);
    assert.equal(res.headers.get("VM-Salt"), null);
  }
  assert.ok(verifies >= 1);
  assert.equal(settles, 0);
});
