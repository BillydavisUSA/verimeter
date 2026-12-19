# How an answer becomes a receipt

## Local topology

Run the CLI and Express process from the same project directory. Only loopback port 4020 is exposed. The demo orchestrates both and can reuse a matching seller. The two roles share a test-only environment. The CLI is the only writer of receipt rows. A third disposable key sponsors fees only in local facilitator mode.

| Module | Responsibility |
| --- | --- |
| `src/server/data.ts` | Read frozen releases, validate product parameters and build discovery entries |
| `src/server/app.ts` | Validate before charging, attach pre-payment commitments, mount the official gate and sign settled responses |
| `src/server/facilitator.ts` | Probe hosted capabilities and implement the local facilitator adapter |
| `src/agent/policy.ts` | Reject untrusted terms before constructing an authorization |
| `src/agent/ledger.ts` | Serialize reservations and enforce unique settled transaction IDs |
| `src/agent/client.ts` | Obtain x402 terms, authorize and check returned evidence |
| `src/shared/proof.ts` | Canonicalize, hash, sign and verify receipts |
| `src/shared/chain.ts` | Decode a testnet transaction and compare the SEP-41 call |
| `src/scripts` | Provision, demonstrate, audit, recheck sources and generate a research note or portable viewer |

The seller uses Express because the official adapter buffers the handler response until settlement. The ledger uses Node's built-in SQLite support to avoid an additional native build step. Testnet network and USDC identifiers are constants. The registered scheme is `exact` on one network only. Prices enter x402 as atomic integer strings. Application code uses BigInt for payment arithmetic.

## What the signatures mean

Let `H(x)` be SHA-256 over canonical UTF-8 JSON. The textual form is `sha256:` plus lowercase hex. For signatures, the SDK signs the 32 digest bytes of `{domain, network, asset, body}` using the seller's Ed25519 key. Domains are prefixed with `VeriMeter/v1/`.

1. Calculate `data_hash = H(data)`. Build the envelope, including the source, vintage, methodology and price.
2. Derive a stable blinding value by signing `{params,envelope}` with the `blind` domain, encoding the signature as base64 and applying H to that string. This avoids publishing a directly guessable hash of a low-cardinality statistic. Repeated identical queries are linkable.
3. Build `claim = {endpoint, params, price_usdc, payee, commitment}` where `commitment = H({salt,envelope})`. Sign the claim in the `quote` domain. The 402 includes `VM-Quote`, `VM-Commitment` and `VM-Provenance` alongside the standard payment terms.
4. The buyer checks the seller against its local configuration. It echoes the commitment when paying. A changed snapshot returns 409 before the gate. The x402 library creates the Soroban authorization. The facilitator submits the transaction.
5. After successful settlement, release `VM-Salt` and sign `{claim, tx_hash, payer}` in the `paid` domain as `VM-Signature`. The proof is portable JSON. The buyer verifies the quote, returned envelope, signature, settlement network, payer and transaction ID format.
6. The demo and live audit independently query Horizon, check success, recompute the outer transaction ID under the testnet passphrase and decode the sole contract invocation. The exact contract, `transfer` function, payer, payee and amount must all match. The archive includes the XDR even when the transaction uses a fee bump.

**Trust boundary.** Stellar records the transfer. The seller signs the association between payment and answer off chain. No data hash is written into the Stellar contract. A seller can publish wrong data or withhold a response. A signature establishes authorship under a key. It cannot establish the publisher's endorsement, guarantee fair exchange, or prove the identity behind a self-supplied public key. Check the payee against a known address. The original three-purchase run uses `GBRTKHNNWYPUHOIG5F7ISOWAJR7AEHY2B4NZEAX45YZK6WHIAYDRYQCZ`. Offline verification has no independent consensus history. Ledger numbers, wall-clock timestamps, budget refusals and local row IDs are contextual metadata.

## Failure handling

- A malformed query, unsupported date or ambiguous input cannot reach the payment gate. A failed policy check records a refusal with no transaction ID.
- SQLite uses WAL and `BEGIN IMMEDIATE`. A reservation counts toward the cap on its UTC creation day while the network call is in progress. Concurrent local clients see that reservation. A confirmed rejection releases it. The budget is local to this database. A different directory or direct wallet use bypasses it.
- A timeout after sending an authorization is ambiguous. Leave the row pending, inspect the buyer's transfer history and avoid automatic retries. The demo has no recovery service. A failed check following confirmed settlement records a paid row with an integrity warning. No automatic refund is claimed.
- The web ledger is read only. Local storage contains full responses. Do not expose the unauthenticated endpoint to other users. For separate services, isolate signing keys and add access controls before transferring receipts.
- `npm run sources` re-fetches the four pinned publisher pages. It checks every dated H.10 value and quarterly GDP, both annual values, timestamps, growth and the revision. Changes to HTML layout, corrections or rate limits can cause a failure. Transient server or transport failures get up to three attempts per page. Data mismatches fail immediately. It never overwrites pinned data. Publishing a revision requires a new snapshot.

## Operational notes

The official [Stellar x402 overview](https://developers.stellar.org/docs/build/agentic-payments/x402) lists the test asset, facilitator options and wallet requirements. This project pins the JS SDK and x402 implementation in the lockfile. Check `/health` for the selected facilitator. An unavailable direct test market may require waiting for liquidity or using a testnet faucet for the printed buyer address. On an account reset, run setup again. Use a new directory to keep runs from different testnet epochs separate.

## Historical queries and the revision memo

The calendar in `data/gdp_releases.json` contains two releases of one series. The free catalog exposes publication times, release labels and links. The buyer resolves a day against its pinned calendar. It refuses dates before the first release. There is no continuous polling.

For `watch` the buyer obtains the current signed quote. Within a single SQLite write transaction it checks policy, searches for a verified paid row for the same parties, parameters, price and commitment, then returns that row or reserves a new charge. A matching pending purchase blocks another attempt. Only the daily spending cap can be bypassed for a free hit. An explicit `buy` remains chargeable. Deleting the database removes this protection.

The revision demo confirms two distinct successful USDC transfers, checks their releases against the local snapshots and serializes `{domain:"VeriMeter/revisions/1",network,asset,proofs}` with the canonical encoder. The order is preliminary, then final. It places the 32 bytes of SHA-256 into a testnet MEMO_HASH and a single manageData operation under `verimeter:revision:v1`. The seller signs and pays the test XLM network fee and the initial entry reserve. The slot is replaceable. Each transaction retains its own memo while testnet history is available. Repeating a completed demo with unchanged receipts and intact export reuses the existing transaction.

The captured revision seller is `GDSFQP37YN46GY7I3RKFZHBJWV5X3CR3VHAPVVN4CC5S6OGD75VVQR73`. The auditor checks both seller receipts and their transaction envelopes, the seller's signature on the memo transaction, entry contents and relative ledger order. Use `--live` to compare all records with Horizon. This does not certify an agency's assertions or attest to the local June lookup. The proof can be shared without exposing a secret key, but it discloses paid answers and both public account IDs.
