import { readFileSync } from "node:fs";
import { z } from "zod";
import { type PaymentRequired } from "@x402/core/types";
import { units, amount } from "../shared/money.js";
import { NETWORK, CONTRACT, ORIGIN } from "../shared/config.js";
import { validQuote, type Claim } from "../shared/proof.js";
const decimal = z.string().refine((s) => {
  try {
    units(s);
    return true;
  } catch {
    return false;
  }
});
const schema = z
  .object({
    max_per_call_usdc: decimal,
    daily_cap_usdc: decimal,
    allowed_endpoints: z.array(z.string()),
    allowed_assets: z.array(z.string()),
    allowed_networks: z.array(z.string()),
    require_provenance: z.boolean(),
    price_caps_usdc: z.record(z.string(), decimal),
  })
  .strict();
export type Policy = z.infer<typeof schema>;
export const policy = () =>
  schema.parse(JSON.parse(readFileSync("agent.policy.json", "utf8")));
export type Quote = {
  claim: Claim;
  quote_sig: string;
  required: PaymentRequired;
  provenance: string | null;
};
export function check(q: Quote, p: Policy, spent: bigint, expected: string) {
  const { required: r, claim: c } = q;
  if (!p.allowed_endpoints.includes(c.endpoint))
    return "Endpoint outside allowlist";
  if (
    r.x402Version !== 2 ||
    r.accepts.length !== 1 ||
    r.resource.url !== ORIGIN + c.endpoint
  )
    return "Unexpected payment resource";
  const a = r.accepts[0];
  if (a.network !== NETWORK || !p.allowed_networks.includes(a.network))
    return "Network denied";
  if (a.asset !== CONTRACT || !p.allowed_assets.includes(a.asset))
    return "Asset denied";
  if (a.payTo !== expected || c.payee !== expected) return "Recipient mismatch";
  if (
    a.scheme !== "exact" ||
    a.extra?.areFeesSponsored !== true ||
    !Number.isInteger(a.maxTimeoutSeconds) ||
    a.maxTimeoutSeconds < 1 ||
    a.maxTimeoutSeconds > 180
  )
    return "Unsupported terms";
  if (
    !/^[1-9]\d{0,18}$/.test(a.amount) ||
    typeof a.amount !== "string" ||
    a.amount !== String(units(c.price_usdc))
  )
    return "Invalid quote";
  const cost = BigInt(a.amount);
  if (cost > units(p.max_per_call_usdc)) return "Per-call limit exceeded";
  if (
    !Object.hasOwn(p.price_caps_usdc, c.endpoint) ||
    cost > units(p.price_caps_usdc[c.endpoint])
  )
    return "Endpoint price limit exceeded";
  if (p.require_provenance && q.provenance !== "sha256-v1")
    return "Provenance unavailable";
  if (!validQuote(c, q.quote_sig)) return "Seller quote signature invalid";
  if (spent + cost > units(p.daily_cap_usdc)) return "Daily budget exceeded";
  return null;
}
export function price(raw: string) {
  if (typeof raw !== "string" || !/^[1-9]\d{0,18}$/.test(raw)) return "0.00";
  return amount(BigInt(raw));
}
