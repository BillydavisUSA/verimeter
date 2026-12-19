import {
  HTTPFacilitatorClient,
  type FacilitatorClient,
} from "@x402/core/server";
import { createEd25519Signer } from "@x402/stellar";
import { ExactStellarScheme } from "@x402/stellar/exact/facilitator";
import { NETWORK, RPC, wallet } from "../shared/config.js";
export const OZ = "https://channels.openzeppelin.com/x402/testnet";
export const COINBASE = "https://www.x402.org/facilitator";
export function local(): FacilitatorClient {
  const signer = createEd25519Signer(wallet("SPONSOR").secret(), NETWORK);
  const scheme = new ExactStellarScheme([signer], {
    rpcConfig: { url: RPC },
    maxTransactionFeeStroops: 500000,
  });
  return {
    getSupported: async () => ({
      kinds: [
        {
          scheme: "exact",
          network: NETWORK,
          x402Version: 2,
          extra: scheme.getExtra(NETWORK),
        },
      ],
      extensions: [],
      signers: { "stellar:*": [signer.address] },
    }),
    verify: (p, r) => scheme.verify(p, r),
    settle: (p, r) => scheme.settle(p, r),
  };
}
export async function select() {
  const mode = process.env.VM_FACILITATOR || "auto";
  if (!["auto", "local", "oz", "coinbase"].includes(mode))
    throw Error("Unknown facilitator");
  for (const [name, url] of [
    ["oz", OZ],
    ["coinbase", COINBASE],
  ]) {
    if (mode !== "auto" && mode !== name) continue;
    try {
      const probe = await fetch(url + "/supported", {
        signal: AbortSignal.timeout(10000),
      });
      if (!probe.ok) throw Error("HTTP " + probe.status);
      const client = new HTTPFacilitatorClient({ url });
      const supported = (await probe.json()) as Awaited<
        ReturnType<FacilitatorClient["getSupported"]>
      >;
      if (
        !supported.kinds.some(
          (k) =>
            k.network === NETWORK &&
            k.scheme === "exact" &&
            k.x402Version === 2 &&
            k.extra?.areFeesSponsored === true,
        )
      )
        throw Error("No sponsored testnet support");
      return {
        name,
        client: {
          getSupported: async () => supported,
          verify: client.verify.bind(client),
          settle: client.settle.bind(client),
        },
      };
    } catch (e) {
      console.warn("Skipping " + name + " · " + (e as Error).message);
      if (mode !== "auto") throw e;
    }
  }
  return { name: "local", client: local() };
}
