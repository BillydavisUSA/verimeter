import { readFileSync } from "node:fs";
import { NETWORK } from "./config.js";
import { verify, canonical, type Proof } from "./proof.js";
import { matchTransfer, type ChainRecord } from "./chain.js";
import { type Row } from "../agent/ledger.js";
export type Evidence = {
  network: string;
  facilitator: string;
  rows: Row[];
  chain: ChainRecord[];
};
export function validateRow(r: Row): r is Row & { proof: Proof } {
  const p = r.proof;
  return Boolean(
    p &&
    verify(p) &&
    r.status === "paid" &&
    r.hash_verified &&
    r.tx_hash === p.tx_hash &&
    r.payee === p.payee &&
    r.payer === p.payer &&
    r.price_usdc === p.price_usdc &&
    r.endpoint === p.endpoint &&
    canonical(r.params) === canonical(p.params) &&
    r.as_of === p.envelope.provenance.as_of &&
    r.data_hash === p.envelope.provenance.data_hash &&
    r.source_name === p.envelope.provenance.source_name,
  );
}
export function readEvidence(file: string) {
  const evidence = JSON.parse(readFileSync(file, "utf8")) as Evidence;
  const { rows, chain } = evidence;
  if (
    evidence.network !== NETWORK ||
    rows.length !== 4 ||
    chain.length !== 3 ||
    new Set(chain.map((c) => c.hash)).size !== 3
  )
    throw Error("Invalid run");
  for (const [i, record] of chain.entries()) {
    const row = rows[i];
    if (
      !validateRow(row) ||
      !matchTransfer(row.proof, record) ||
      row.payee !== rows[0].payee ||
      row.payer !== rows[0].payer ||
      row.endpoint !== ["/v1/fx/rate", "/v1/fx/history", "/v1/macro/gdp"][i] ||
      row.price_usdc !== ["0.01", "0.05", "0.10"][i]
    )
      throw Error("Invalid evidence at row " + (i + 1));
  }
  if (
    rows[3].status !== "rejected" ||
    rows[3].tx_hash !== null ||
    rows[3].reason !== "Daily budget exceeded"
  )
    throw Error("Missing refusal");
  return evidence;
}
