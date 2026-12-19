import { config } from "dotenv";
import { Keypair } from "@stellar/stellar-sdk";
config({ quiet: true });
export const NETWORK = "stellar:testnet" as const;
export const ISSUER =
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
export const CONTRACT =
  "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
export const HORIZON = "https://horizon-testnet.stellar.org";
export const RPC = "https://soroban-testnet.stellar.org";
export const PORT = Number(process.env.VM_PORT || 4020);
export const ORIGIN = "http://127.0.0.1:" + PORT;
export const explorer = (tx: string) =>
  "https://stellar.expert/explorer/testnet/tx/" + tx;
export function wallet(role: "BUYER" | "SELLER" | "SPONSOR") {
  const secret = process.env["VM_" + role];
  if (!secret) throw Error("Missing test account. Run npm run setup:testnet.");
  return Keypair.fromSecret(secret);
}
export function failure(e: unknown) {
  console.error(
    "✗ " +
      (e instanceof Error ? e.message : "Operation failed")
        .replace(/S[A-Z2-7]{55}/g, "[redacted]")
        .slice(0, 300),
  );
  process.exitCode = 1;
}
