import {
  Address,
  Networks,
  TransactionBuilder,
  scValToNative,
} from "@stellar/stellar-sdk";
import { HORIZON, CONTRACT } from "./config.js";
import { type Proof, verify } from "./proof.js";
import { units } from "./money.js";

export type ChainRecord = {
  hash: string;
  ledger: number;
  created_at: string;
  successful: boolean;
  envelope_xdr: string;
};
export function matchTransfer(proof: Proof, record: ChainRecord) {
  if (!verify(proof) || !record.successful || record.hash !== proof.tx_hash)
    return false;
  const tx = TransactionBuilder.fromXDR(record.envelope_xdr, Networks.TESTNET);
  if (
    Buffer.from(tx.hash()).toString("hex") !== proof.tx_hash ||
    tx.operations.length !== 1
  )
    return false;
  const op = tx.operations[0];
  if (
    op.type !== "invokeHostFunction" ||
    op.func.type !== "hostFunctionTypeInvokeContract"
  )
    return false;
  const call = op.func.invokeContract;
  if (
    Address.fromScAddress(call.contractAddress).toString() !== CONTRACT ||
    call.functionName.toString() !== "transfer" ||
    call.args.length !== 3
  )
    return false;
  const [from, to, n] = call.args.map((x) => scValToNative(x));
  return (
    from === proof.payer && to === proof.payee && n === units(proof.price_usdc)
  );
}
export async function confirm(proof: Proof) {
  if (!verify(proof)) throw Error("Bad proof");
  const response = await fetch(HORIZON + "/transactions/" + proof.tx_hash, {
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok)
    throw Error(
      "Horizon HTTP " +
        response.status +
        " · check ingestion delay or a testnet reset",
    );
  const { hash, ledger, created_at, successful, envelope_xdr } =
    (await response.json()) as ChainRecord;
  const record = { hash, ledger, created_at, successful, envelope_xdr };
  if (!matchTransfer(proof, record)) throw Error("On-chain transfer mismatch");
  return record;
}
