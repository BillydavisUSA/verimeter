import {
  Horizon,
  Memo,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { setup } from "./accounts.js";
import { start } from "../server/listen.js";
import { policy } from "../agent/policy.js";
import { Ledger } from "../agent/ledger.js";
import { buy } from "../agent/client.js";
import { report } from "../agent/output.js";
import {
  NETWORK,
  HORIZON,
  ORIGIN,
  explorer,
  wallet,
  failure,
} from "../shared/config.js";
import { hash, type Proof } from "../shared/proof.js";
import { asOf, vintagePath } from "../shared/releases.js";
import {
  bundle,
  checkpoints,
  checkPair,
  lookup,
  readRevision,
  slot,
  verifyRevision,
  type Bundle,
} from "../shared/revision.js";

const file = "exports/revision.json";
async function publish(b: Bundle) {
  const signer = wallet("SELLER");
  if (b.proofs.some((p) => p.payee !== signer.publicKey()))
    throw Error("Publisher key mismatch");
  const memo = hash(b),
    raw = Buffer.from(memo.slice(7), "hex");
  const server = new Horizon.Server(HORIZON);
  const account = await server.loadAccount(signer.publicKey());
  const tx = new TransactionBuilder(account, {
    fee: "10000",
    networkPassphrase: Networks.TESTNET,
  })
    .addMemo(Memo.hash(raw))
    .addOperation(Operation.manageData({ name: slot, value: raw }))
    .setTimeout(180)
    .build();
  tx.sign(signer);
  const id = Buffer.from(tx.hash()).toString("hex");
  console.log("Publishing receipt digest · " + explorer(id));
  await server.submitTransaction(tx);
  return lookup(id).catch(async () => {
    await wait(3000);
    return lookup(id);
  });
}
async function demo() {
  await setup();
  const existing = await fetch(ORIGIN + "/health", {
    signal: AbortSignal.timeout(2500),
    redirect: "error",
  }).catch(() => null);
  const server = existing ? null : await start();
  const db = new Ledger();
  try {
    const health = (await (
      existing ?? (await fetch(ORIGIN + "/health"))
    ).json()) as { network: string; payee: string };
    if (
      health.network !== NETWORK ||
      health.payee !== wallet("SELLER").publicKey()
    )
      throw Error("Unexpected seller");
    const proofs: Proof[] = [];
    for (const day of checkpoints) {
      const before = new Set(db.rows().map((r) => r.id));
      const row = await buy(db, vintagePath, asOf(day), policy(), true);
      if (row.status !== "paid" || !row.hash_verified || !row.proof)
        throw Error(row.reason || "Unverified release");
      console.log(
        day +
          "  " +
          row.params.release +
          "  " +
          row.proof.envelope.data.value +
          " × 100 million CNY",
      );
      if (before.has(row.id))
        console.log("✓ Reused " + row.tx_hash + " · 0.00 new USDC");
      else report(row);
      if (day === checkpoints[1]) {
        if (!before.has(row.id) || proofs[0].tx_hash !== row.tx_hash)
          throw Error("Expected a cache hit");
      } else proofs.push(row.proof);
    }
    const b = bundle(proofs),
      memo = hash(b);
    const transfers = await Promise.all(proofs.map((p) => lookup(p.tx_hash)));
    checkPair(b, transfers);
    const saved = existsSync(file) ? readRevision(file) : null;
    const anchor =
      saved?.memo === memo ? await lookup(saved.anchor.hash) : await publish(b);
    const evidence = verifyRevision({ bundle: b, memo, transfers, anchor });
    mkdirSync("exports", { recursive: true });
    writeFileSync(file, JSON.stringify(evidence, null, 2) + "\n");
    console.log(
      "✓ Two paid vintages · one unchanged check · " +
        memo +
        "\n" +
        explorer(anchor.hash) +
        "\nOpen this run with npm run review -- --latest",
    );
  } finally {
    db.db.close();
    server?.close();
  }
}
demo().catch(failure);
