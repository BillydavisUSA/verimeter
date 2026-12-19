import { verifyRevision, live } from "../shared/revision.js";
import { hash } from "../shared/proof.js";
import { readFileSync } from "node:fs";
import { verify, type Proof } from "../shared/proof.js";
import { readEvidence, validateRow } from "../shared/evidence.js";
import { confirm } from "../shared/chain.js";
import { failure } from "../shared/config.js";
import { type Row } from "../agent/ledger.js";

async function audit() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--")) || "docs/evidence.json";
  const input = JSON.parse(readFileSync(file, "utf8"));
  if (input.bundle) {
    const r = verifyRevision(input);
    console.log("✓ Two seller-signed GDP receipts and matched USDC transfers");
    console.log(
      "✓ Seller-signed Stellar transaction · " + r.anchor.hash + " · " + r.memo,
    );
    if (args.includes("--live")) {
      await live(r);
      console.log("✓ Horizon confirmed both payments and the memo transaction");
    }
    if (args.includes("--tamper")) {
      const copy = structuredClone(r);
      const e = copy.bundle.proofs[0].envelope;
      e.data.value = "1348066";
      e.provenance.data_hash = hash(e.data);
      let caught = false;
      try {
        verifyRevision(copy);
      } catch {
        caught = true;
      }
      if (!caught || hash(copy.bundle) === r.memo)
        throw Error("Altered release escaped detection");
      console.log(
        "✓ Replacing the preliminary value and rehashing it broke the evidence",
      );
    }
    return;
  }
  let proofs: Proof[];
  if (input.chain)
    proofs = readEvidence(file)
      .rows.slice(0, 3)
      .map((r) => r.proof!);
  else if (input.rows) {
    proofs = input.rows
      .filter((r: Row) => r.status === "paid")
      .map((r: Row) => {
        if (!validateRow(r)) throw Error("Receipt mismatch");
        return r.proof;
      });
  } else proofs = [input];
  if (
    !proofs.length ||
    new Set(proofs.map((p) => p.tx_hash)).size !== proofs.length
  )
    throw Error("Empty or duplicate transactions");
  for (const p of proofs) {
    if (!verify(p)) throw Error("Data, commitment or signature mismatch");
    console.log(
      "✓ " +
        p.endpoint +
        " · " +
        p.price_usdc +
        " USDC · " +
        p.envelope.provenance.data_hash,
    );
    if (args.includes("--live"))
      console.log(
        "✓ Horizon confirmed ledger " +
          (await confirm(p)).ledger +
          " · " +
          p.tx_hash,
      );
  }
  if (input.chain)
    console.log("✓ Matched all three archived transaction envelopes");
  if (args.includes("--tamper")) {
    const copy = structuredClone(proofs[0]);
    copy.envelope.data.value = "edited";
    if (verify(copy)) throw Error("Mutation was not detected");
    console.log("✓ Detected a changed value in a temporary copy");
  }
}
audit().catch(failure);
