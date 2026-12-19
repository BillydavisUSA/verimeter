import { createHash } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { CONTRACT, NETWORK } from "./config.js";

export function canonical(x: unknown): string {
  if (Array.isArray(x)) return "[" + x.map(canonical).join(",") + "]";
  if (x && typeof x === "object") {
    const obj = x as Record<string, unknown>;
    return (
      "{" +
      Object.keys(obj)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(obj[k]))
        .join(",") +
      "}"
    );
  }
  if (x === undefined || (typeof x === "number" && !Number.isFinite(x)))
    throw Error("Expected JSON");
  return JSON.stringify(x);
}
export const hash = (x: unknown) =>
  "sha256:" + createHash("sha256").update(canonical(x), "utf8").digest("hex");
export type Params = Record<string, string>;
export type Envelope = {
  data: Record<string, unknown>;
  provenance: {
    source_name: string;
    source_url: string;
    as_of: string;
    method: string;
    sample: boolean;
    data_hash: string;
  };
  receipt: { endpoint: string; price_usdc: string; settlement: string };
};
export type Claim = {
  endpoint: string;
  params: Params;
  price_usdc: string;
  payee: string;
  commitment: string;
};
export type Proof = Claim & {
  quote_sig: string;
  tx_hash: string;
  payer: string;
  salt: string;
  envelope: Envelope;
  signature: string;
};
export const digest = (kind: string, body: unknown) =>
  Buffer.from(
    hash({
      domain: "VeriMeter/v1/" + kind,
      network: NETWORK,
      asset: CONTRACT,
      body,
    }).slice(7),
    "hex",
  );
export function offer(seller: Keypair, params: Params, envelope: Envelope) {
  const { endpoint, price_usdc } = envelope.receipt;
  // Conceal low-entropy statistics until purchase. Stable across the HTTP retry.
  const salt = hash(
    Buffer.from(seller.sign(digest("blind", { params, envelope }))).toString(
      "base64",
    ),
  );
  const claim = {
    endpoint,
    params,
    price_usdc,
    payee: seller.publicKey(),
    commitment: hash({ salt, envelope }),
  };
  return {
    claim,
    salt,
    quote_sig: Buffer.from(seller.sign(digest("quote", claim))).toString(
      "base64",
    ),
  };
}
export function validQuote(claim: Claim, sig: string) {
  try {
    return Keypair.fromPublicKey(claim.payee).verify(
      digest("quote", claim),
      Buffer.from(sig, "base64"),
    );
  } catch {
    return false;
  }
}
export function validEnvelope(e: Envelope) {
  try {
    const p = e.provenance;
    return Boolean(
      e.data &&
      typeof e.data === "object" &&
      p.source_name &&
      p.source_url.startsWith("https://") &&
      p.method &&
      Number.isFinite(Date.parse(p.as_of)) &&
      typeof p.sample === "boolean" &&
      p.data_hash === hash(e.data),
    );
  } catch {
    return false;
  }
}
export function verify(p: Proof) {
  try {
    const {
      endpoint,
      params,
      price_usdc,
      payee,
      commitment,
      tx_hash,
      payer,
      envelope,
      salt,
    } = p;
    const claim = { endpoint, params, price_usdc, payee, commitment };
    return (
      validEnvelope(envelope) &&
      envelope.receipt.endpoint === endpoint &&
      envelope.receipt.price_usdc === price_usdc &&
      envelope.receipt.settlement === "x402-stellar-testnet" &&
      hash({ salt, envelope }) === commitment &&
      validQuote(claim, p.quote_sig) &&
      /^[a-f0-9]{64}$/.test(tx_hash) &&
      Keypair.fromPublicKey(payee).verify(
        digest("paid", { claim, tx_hash, payer }),
        Buffer.from(p.signature, "base64"),
      )
    );
  } catch {
    return false;
  }
}
