import { x402Client, x402HTTPClient } from "@x402/fetch";
import { createEd25519Signer } from "@x402/stellar";
import { ExactStellarScheme } from "@x402/stellar/exact/client";
import { NETWORK, RPC, ORIGIN, wallet, explorer } from "../shared/config.js";
import {
  verify,
  type Params,
  type Proof,
  type Envelope,
} from "../shared/proof.js";
import { type Ledger, type Row } from "./ledger.js";
import { price, type Quote, policy } from "./policy.js";

const transport = new x402HTTPClient(new x402Client());
function get(
  endpoint: string,
  params: Params,
  headers: Record<string, string> = {},
) {
  if (!/^\/v1\/[a-z]+\/[a-z]+$/.test(endpoint)) throw Error("Invalid endpoint");
  return fetch(ORIGIN + endpoint + "?" + new URLSearchParams(params), {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(150000),
  });
}
export async function quote(endpoint: string, params: Params): Promise<Quote> {
  const r = await get(endpoint, params);
  if (r.status !== 402)
    throw Error(
      "Expected 402, got " + r.status + ". Check parameters and /catalog.",
    );
  const required = transport.getPaymentRequiredResponse((name) =>
    r.headers.get(name),
  );
  const a = required.accepts[0];
  const claim = {
    endpoint,
    params,
    payee: a.payTo,
    price_usdc: price(a.amount),
    commitment: r.headers.get("VM-Commitment") || "",
  };
  return {
    claim,
    required,
    quote_sig: r.headers.get("VM-Quote") || "",
    provenance: r.headers.get("VM-Provenance"),
  };
}
export function showQuote(q: Quote) {
  const a = q.required.accepts[0];
  console.log(
    "402 " +
      q.claim.endpoint +
      "   " +
      q.claim.price_usdc +
      " USDC\nrecipient: " +
      a.payTo +
      "\nasset:     " +
      a.asset +
      "\nnetwork:   " +
      a.network +
      " · " +
      a.maxTimeoutSeconds +
      "s",
  );
}
export function showPaid(row: Row) {
  console.log(
    "tx: " +
      row.tx_hash +
      "\nexplorer: " +
      explorer(row.tx_hash!) +
      "\ndata_hash verified: " +
      (row.hash_verified ? "yes" : "no"),
  );
}
export async function buy(
  db: Ledger,
  endpoint: string,
  params: Params,
  p = policy(),
  reuse = false,
) {
  const key = wallet("BUYER"),
    payer = key.publicKey(),
    payee = wallet("SELLER").publicKey();
  if (!p.allowed_endpoints.includes(endpoint))
    return db.reject(
      endpoint,
      params,
      payer,
      payee,
      "Endpoint outside allowlist",
    );
  let q: Quote, row: Row;
  try {
    q = await quote(endpoint, params);
    row = db.reserve(q, p, payer, payee, reuse);
  } catch (e) {
    return db.reject(endpoint, params, payer, payee, (e as Error).message);
  }
  if (row.status !== "pending") return row;
  let sent = false;
  try {
    const signer = createEd25519Signer(key.secret(), NETWORK);
    const client = new x402Client().register(
      NETWORK,
      new ExactStellarScheme(signer, { url: RPC }),
    );
    const payload = await client.createPaymentPayload(q.required);
    const headers = transport.encodePaymentSignatureHeader(payload);
    sent = true;
    const r = await get(endpoint, params, {
      ...headers,
      "VM-Commitment": q.claim.commitment,
    });
    if (!r.ok) {
      const reason =
        "HTTP " + r.status + " · " + (await r.text()).slice(0, 180);
      if (
        r.status === 409 ||
        (r.status === 402 && reason.includes("Payment rejected"))
      )
        return db.finish(row, { status: "rejected", reason });
      throw Error(reason);
    }
    const settled = transport.getPaymentSettleResponse((name) =>
      r.headers.get(name),
    );
    if (
      !settled.success ||
      settled.network !== NETWORK ||
      !/^[0-9a-f]{64}$/.test(settled.transaction)
    )
      throw Error("Missing settlement confirmation");
    const envelope = (await r.json().catch(() => null)) as Envelope;
    const proof: Proof = {
      ...q.claim,
      quote_sig: q.quote_sig,
      tx_hash: settled.transaction,
      payer,
      salt: r.headers.get("VM-Salt") || "",
      signature: r.headers.get("VM-Signature") || "",
      envelope,
    };
    const valid =
      verify(proof) &&
      settled.payer === payer &&
      (!settled.amount || settled.amount === q.required.accepts[0].amount);
    const provenance = envelope?.provenance;
    const paid = db.finish(row, {
      status: "paid",
      proof,
      tx_hash: proof.tx_hash,
      hash_verified: valid,
      data_hash: provenance?.data_hash ?? null,
      source_name: provenance?.source_name ?? null,
      as_of: provenance?.as_of ?? null,
      reason: valid ? null : "Provenance or signed receipt mismatch",
    });
    if (!valid)
      console.error("! Quarantined paid response. Do not use this data.");
    return paid;
  } catch (e) {
    const reason = (e as Error).message
      .replace(/S[A-Z2-7]{55}/g, "[redacted]")
      .slice(0, 250);
    return db.finish(row, { status: sent ? "pending" : "rejected", reason });
  }
}
