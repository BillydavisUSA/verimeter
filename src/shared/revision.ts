import {
  Keypair,
  Networks,
  TransactionBuilder,
  Transaction,
} from "@stellar/stellar-sdk";
import { readFileSync } from "node:fs";
import { hash, canonical, type Proof } from "./proof.js";
import { matchTransfer, type ChainRecord } from "./chain.js";
import { CONTRACT, HORIZON, NETWORK } from "./config.js";
import { asOf, vintagePath } from "./releases.js";
import { resolve } from "../server/data.js";
export const slot = "verimeter:revision:v1";
export const checkpoints = ["2025-01-18", "2025-06-30", "2025-12-26"];
export type Bundle = {
  domain: "VeriMeter/revisions/1";
  network: typeof NETWORK;
  asset: typeof CONTRACT;
  proofs: Proof[];
};
export type Revision = {
  bundle: Bundle;
  transfers: ChainRecord[];
  anchor: ChainRecord;
  memo: string;
};
export function bundle(proofs: Proof[]): Bundle {
  return {
    domain: "VeriMeter/revisions/1",
    network: NETWORK,
    asset: CONTRACT,
    proofs,
  };
}
export function checkPair(b: Bundle, transfers: ChainRecord[]) {
  const { proofs } = b;
  if (
    canonical(b) !== canonical(bundle(proofs)) ||
    proofs.length !== 2 ||
    transfers.length !== 2 ||
    proofs[0].tx_hash === proofs[1].tx_hash
  )
    throw Error("Expected two distinct testnet purchases");
  for (const [i, p] of proofs.entries()) {
    const params = asOf(checkpoints[i * 2]);
    if (
      p.endpoint !== vintagePath ||
      canonical(p.params) !== canonical(params) ||
      p.payer !== proofs[0].payer ||
      p.payee !== proofs[0].payee ||
      !matchTransfer(p, transfers[i]) ||
      canonical(p.envelope) !== canonical(resolve(vintagePath, params))
    )
      throw Error("Release or transfer mismatch at position " + i);
  }
}
export function verifyRevision(r: Revision) {
  const { bundle: b, transfers, anchor, memo } = r;
  checkPair(b, transfers);
  if (
    hash(b) !== memo ||
    anchor.successful !== true ||
    !transfers.every(
      (x) => Number.isSafeInteger(x.ledger) && x.ledger < anchor.ledger,
    )
  )
    throw Error("Revision digest or ledger order mismatch");
  const tx = TransactionBuilder.fromXDR(anchor.envelope_xdr, Networks.TESTNET);
  const payee = b.proofs[0].payee;
  if (
    !(tx instanceof Transaction) ||
    tx.source !== payee ||
    Buffer.from(tx.hash()).toString("hex") !== anchor.hash ||
    tx.signatures.length !== 1 ||
    !Keypair.fromPublicKey(payee).verify(tx.hash(), tx.signatures[0].signature)
  )
    throw Error("Invalid publisher transaction");
  const bytes = Buffer.from(memo.slice(7), "hex");
  const op = tx.operations[0];
  if (
    tx.memo.type !== "hash" ||
    !Buffer.from(tx.memo.value as Uint8Array).equals(bytes) ||
    tx.operations.length !== 1 ||
    op.type !== "manageData" ||
    op.source ||
    op.name !== slot ||
    !op.value ||
    !Buffer.from(op.value).equals(bytes)
  )
    throw Error("Stellar memo or account entry mismatch");
  return r;
}
export function readRevision(file = "docs/revision.json") {
  return verifyRevision(JSON.parse(readFileSync(file, "utf8")));
}
export async function lookup(id: string): Promise<ChainRecord> {
  if (!/^[a-f0-9]{64}$/.test(id)) throw Error("Invalid transaction ID");
  const response = await fetch(HORIZON + "/transactions/" + id, {
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw Error("Horizon HTTP " + response.status);
  const { hash, ledger, successful, created_at, envelope_xdr } =
    (await response.json()) as ChainRecord;
  if (id !== hash || successful !== true)
    throw Error("Unconfirmed transaction");
  return { hash, ledger, successful, created_at, envelope_xdr };
}
export async function live(r: Revision) {
  verifyRevision(r);
  await Promise.all(
    [...r.transfers, r.anchor].map(async (t) => {
      const current = await lookup(t.hash);
      if (canonical(t) !== canonical(current))
        throw Error("Horizon record mismatch");
    }),
  );
}
