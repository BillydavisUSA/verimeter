import { readFileSync, writeFileSync, existsSync, chmodSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import {
  Asset,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  Horizon,
} from "@stellar/stellar-sdk";
import { HORIZON, ISSUER, CONTRACT, wallet } from "../shared/config.js";
import { units, amount } from "../shared/money.js";

const server = new Horizon.Server(HORIZON);
const usdc = new Asset("USDC", ISSUER);
function keys() {
  let file = existsSync(".env") ? readFileSync(".env", "utf8") : "";
  for (const role of ["BUYER", "SELLER", "SPONSOR"] as const) {
    const key = "VM_" + role;
    if (!process.env[key]) {
      const secret = Keypair.random().secret();
      file =
        file.replace(new RegExp("^" + key + "[ \\t]*=.*$", "gm"), "") +
        "\n" +
        key +
        "=" +
        secret +
        "\n";
      process.env[key] = secret;
    }
  }
  writeFileSync(".env", file, { mode: 0o600 });
  chmodSync(".env", 0o600);
  if (
    new Set(
      [wallet("BUYER"), wallet("SELLER"), wallet("SPONSOR")].map((x) =>
        x.publicKey(),
      ),
    ).size !== 3
  )
    throw Error("Use three distinct test accounts");
}
async function account(k: Keypair) {
  const id = k.publicKey();
  const check = await fetch(HORIZON + "/accounts/" + id, {
    signal: AbortSignal.timeout(20000),
  });
  if (check.status === 404) {
    console.log("Friendbot   " + id);
    const r = await fetch("https://friendbot.stellar.org/?addr=" + id, {
      signal: AbortSignal.timeout(60000),
    });
    if (!r.ok && !(await fetch(HORIZON + "/accounts/" + id)).ok)
      throw Error("Friendbot HTTP " + r.status + " — rerun setup:testnet");
  } else if (!check.ok) throw Error("Horizon HTTP " + check.status);
  return load(k);
}
async function load(k: Keypair) {
  for (let i = 0; ; i++) {
    try {
      return await server.loadAccount(k.publicKey());
    } catch (e) {
      if (i >= 3) throw e;
      await delay(1800);
    }
  }
}
async function submit(
  k: Keypair,
  operation: ReturnType<typeof Operation.changeTrust>,
) {
  const tx = new TransactionBuilder(await load(k), {
    fee: "10000",
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(operation)
    .setTimeout(180)
    .build();
  tx.sign(k);
  try {
    await server.submitTransaction(tx);
  } catch (e) {
    const codes = (
      e as { response?: { data?: { extras?: { result_codes?: unknown } } } }
    ).response?.data?.extras?.result_codes;
    if (codes) throw Error("Testnet operation failed " + JSON.stringify(codes));
    throw e;
  }
}
function balance(a: Horizon.AccountResponse) {
  return a.balances.find(
    (b) =>
      b.asset_type === "credit_alphanum4" &&
      b.asset_code === "USDC" &&
      b.asset_issuer === ISSUER,
  )?.balance;
}
async function prepare(k: Keypair) {
  const a = await account(k);
  if (balance(a) === undefined)
    await submit(k, Operation.changeTrust({ asset: usdc }));
  const b = balance(await load(k));
  if (b === undefined)
    throw Error("USDC trustline not visible yet. Rerun setup:testnet.");
  return b;
}
export async function setup() {
  if (usdc.contractId(Networks.TESTNET) !== CONTRACT)
    throw Error("Asset mismatch");
  keys();
  const buyer = wallet("BUYER");
  const [funds] = await Promise.all([
    prepare(buyer),
    prepare(wallet("SELLER")),
    account(wallet("SPONSOR")),
  ]);
  if (units(funds) < units("1")) {
    const routes = await server
      .strictReceivePaths([Asset.native()], usdc, "5")
      .call();
    const route = routes.records.find(
      (r) => r.path.length === 0 && units(r.source_amount) <= units("90"),
    );
    if (!route)
      throw Error(
        "No direct testnet XLM/USDC path below 90 XLM. Retry later or send 5 test USDC from the Circle faucet to " +
          buyer.publicKey(),
      );
    const max = amount((units(route.source_amount) * 105n) / 100n + 1n);
    await submit(
      buyer,
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: max,
        destination: buyer.publicKey(),
        destAsset: usdc,
        destAmount: "5",
        path: [],
      }),
    );
  }
  const current = balance(await load(buyer));
  if (!current || units(current) < units("0.16"))
    throw Error("Testnet USDC funding pending. Retry setup.");
  console.log(
    "✓ USDC trustlines ready\nBuyer       " +
      buyer.publicKey() +
      "  " +
      current +
      " test USDC\nSeller      " +
      wallet("SELLER").publicKey(),
  );
}
