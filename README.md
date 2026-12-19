# VeriMeter

Buy one cited statistic over x402 on Stellar, enforce a spending limit before signing, and take a verifiable receipt into the report that used it.

**MIT** · **Node 22.13+** · **stellar:testnet**

## Would a revision change your agent’s decision?

China’s 2024 GDP was [first reported](https://www.stats.gov.cn/sj/zxfb/202501/t20250118_1958363.html) as ¥134.9084 trillion. The [final release](https://www.stats.gov.cn/sj/zxfb/202512/t20251226_1962144.html) lowered it to ¥134.8066 trillion. An agent that flags GDP at or above ¥134.85 trillion should have raised the flag in January and cleared it in December. Both answers are defensible if you keep the dates and the receipts.

```sh
npm ci
npm run review
```

Open [the review desk](http://127.0.0.1:4020/ledger). No wallet is needed. Click January, June and December in order. June reuses the January payment. Move the threshold, try **Change one digit**, restore the original, then choose **Check Horizon** to compare against Stellar. The second tab shows a separate recorded run with three paid requests and a budget refusal. Stop the server with Ctrl+C before starting another demo.

| Historical cutoff in China | Release returned | New test USDC | Evidence from the recorded replay |
| --- | --- | ---: | --- |
| 18 Jan 2025 | Preliminary | 0.04 | [First payment](https://stellar.expert/explorer/testnet/tx/c45298d3e1d2ba23813b06261d9278da8f46d87cafa1ebca5b646ae7f627a55d) |
| 30 Jun 2025 | Preliminary | 0.00 | Same transaction, verified locally against the current quote |
| 26 Dec 2025 | Final | 0.04 | [Second payment](https://stellar.expert/explorer/testnet/tx/2846e8e627295ffb51fb08ea1926d5e8f0481e2e89bf978a4185203567b80b7c) |

The seller wrote a digest of both receipts to [a third testnet transaction](https://stellar.expert/explorer/testnet/tx/cc7af59209fea9c8c2c23e01d3ffb499f8e4bbf2ff8b23c99f9c3b26e73f9484). This costs the buyer no USDC. It dates the evidence to the replay in December 2026. It cannot establish what an agent actually knew in 2025. The threshold is an illustrative rule. The source agency did not sign the data.

### Reproduce or audit the revision

```sh
npm run audit -- docs/revision.json --tamper
npm run audit -- docs/revision.json --live
npm run demo:revision
npm run audit -- exports/revision.json --live
npm run review -- --latest
```

The first two commands verify the [captured evidence](docs/revision.json). Only `--live` needs network access for the audit. The demo provisions disposable test accounts, buys any missing releases, checks both transfers and publishes the digest. It stops its own server. The last command opens the new evidence in the first tab. The receipt ledger tab still shows the separate packaged run. Use `npm run snapshot -- docs/evidence.json exports/revision.json` for a portable version. The HTML checks the digest locally. Its optional direct Horizon lookup requires a browser and network that allow the request. The local review server verifies all three records when you click **Check Horizon**.

With the live seller running, `npm run agent -- watch 2025-06-30` selects the latest release in the frozen calendar by the end of that day. Add `--json` for a reuse flag and receipt. A fresh signed quote and a verified matching purchase allow reuse even at zero remaining daily budget. Ordinary `buy` is always a new purchase.

## Run the original spending demo

```sh
npm ci
npm run demo
```

Open [the local ledger](http://127.0.0.1:4020/ledger). Pick the history row, change the last observation from `6.6808` to `6.6809` and select **Verify hash**. Reset it to restore a match. The fourth request shows why the agent stopped spending. Everything runs on testnet with generated accounts.

**Review without a network after install** — Run `npm run review` instead of the demo. It validates and displays [the captured testnet run](docs/evidence.json) without creating a wallet. Use `npm run audit -- --tamper` to check both seller signatures, the committed answer, all three transaction envelopes and an edited copy. See the [research note](docs/BRIEF.md) or [two-minute walkthrough](docs/DEMO.md).

```text
 Research agent ── GET /catalog, query ──────> Express + x402 seller
                <── 402 + signed commitment ──          │
 Policy + SQLite ── Soroban authorization ────> verify & settle
                <── data + signed receipt ─────         │
       │                                         Stellar testnet
       └── /ledger · audit · research note             USDC
```

### Why pay for a public number?

A financial research agent may need three observations for one article. A reviewer later needs the original release, units, date, calculation and spend. The publisher provides the underlying figures. The seller charges for a reproducible answer with an explicit vintage and a portable record of what it served. The underlying statistics remain publicly accessible.

For example, the annual and fourth-quarter growth rates sit beside one another in the same release. VeriMeter returns **4.5%** for China's 2025 Q4 real growth and labels the nominal level in units of 100 million yuan. Reporting the adjacent full-year rate of 5.0% for Q4 would change the answer. A buyer can check the publisher independently with `npm run sources`.

This prototype targets developers of research agents and small data publishers. The example prices are test tariffs. No customer adoption or willingness to pay is assumed. The first commercial experiment would compare analyst review time and citation errors for a fixed set of research notes with and without these receipts.

## Run it from a fresh checkout

Use a recent Node 22 LTS (22.13 or later) or Node 24, npm and a writable project directory. Run all commands from the repository root. No hosted credentials, funded wallet or native SQLite installation required.

| Command | Expected result |
| --- | --- |
| `npm ci` or `npm install` | Install the locked dependencies. Prefer `ci` to reproduce the run. |
| `npm run setup:testnet` | Optional separate provisioning. Print two public addresses and the test USDC balance. |
| `npm run demo` | Reuse or create accounts, start or reuse the matching API, quote, buy three answers, check each transfer against Horizon and reject one request. |
| `npm run demo -- --once` | Alternative for a terminal run. Shut down the server created by this command at the end. |
| `npm run build` and `npm test` | Compile strict TypeScript and run offline tests. |
| `npm run audit -- --live` | Check the captured run against Horizon. No signing or purchase. |
| `npm run audit -- exports/latest.json --live` | Check the most recent locally completed run. |
| `npm run brief -- exports/latest.json` | Rebuild the source-linked research note without more payments. |
| `npm run snapshot` | Save a self-contained viewer of the captured run in `exports/VeriMeter-Ledger.html`. Pass `-- exports/latest.json` for a new run. |

The demo leaves the API available until Ctrl+C. Stop the review server before launching the live demo on the same port. A fresh run needs the public testnet, Friendbot, Horizon, Soroban RPC and a liquid test market. Allow time for several ledgers to close. The ledger is cumulative. The console summary and `exports/latest.json` cover one run.

### Captured terminal excerpt

```text
✓ /v1/fx/rate · 0.01 USDC · Federal Reserve · H.10 · 2026-12-11
{"base":"USD","quote":"CNY","date":"2026-12-11","value":"6.6808","unit":"CNY per USD"}
tx: 596569d3e319a570d29073f28f21f079036d0b84f445342464ff679f9bee900d
explorer: https://stellar.expert/explorer/testnet/tx/596569d3e319a570d29073f28f21f079036d0b84f445342464ff679f9bee900d
data_hash verified: yes
✓ Confirmed transfer · ledger 6331794
```

## Evidence from 19 December 2026

Three purchases used the Coinbase hosted testnet facilitator. Total paid was **0.16 test USDC**. The fourth request temporarily tightened the daily cap to zero for that call. The persistent policy did not change. Click a hash for Stellar Expert, or the ledger number for the raw Horizon record.

| Query | USDC | Ledger | Transaction |
| --- | ---: | ---: | --- |
| Rate | 0.01 | [6331794](https://horizon-testnet.stellar.org/transactions/596569d3e319a570d29073f28f21f079036d0b84f445342464ff679f9bee900d) | [596569d3…9bee900d](https://stellar.expert/explorer/testnet/tx/596569d3e319a570d29073f28f21f079036d0b84f445342464ff679f9bee900d) |
| History | 0.05 | [6331797](https://horizon-testnet.stellar.org/transactions/170c9ef1c2e3dcea1eac04886c311daa50246aec838bc5ccfe38a06d2013520d) | [170c9ef1…2013520d](https://stellar.expert/explorer/testnet/tx/170c9ef1c2e3dcea1eac04886c311daa50246aec838bc5ccfe38a06d2013520d) |
| GDP | 0.10 | [6331801](https://horizon-testnet.stellar.org/transactions/58ae1e8c248dcd249b9b8d6eabc4e927fd24a9cad3fc10d89d3cd0fbc9ae2999) | [58ae1e8c…c9ae2999](https://stellar.expert/explorer/testnet/tx/58ae1e8c248dcd249b9b8d6eabc4e927fd24a9cad3fc10d89d3cd0fbc9ae2999) |
| Over budget | 0.00 | — | Rejected before signing |

The archived evidence contains the full hashes, public addresses, paid payloads, signatures and transaction XDR. The testnet can reset. Offline audit rechecks the contents of each envelope and its transaction ID. Use a live network lookup to establish inclusion and success independently. The rejected row is a local policy record.

## Interface

`GET /health`, `GET /catalog`, `GET /ledger` and `GET /api/receipts` are free. The catalog uses the Bazaar discovery builder with query and response schemas and placeholder output examples. All paid routes use GET. Unsupported combinations return 400 before payment.

| Route and example | Test USDC | Return value |
| --- | ---: | --- |
| `/v1/fx/rate?base=USD&quote=CNY` | 0.01 | Last published rate in the snapshot or exact `date=YYYY-MM-DD` |
| `/v1/fx/history?base=USD&quote=CNY&days=30` | 0.05 | Oldest-first `series` of 1–90 published observations up to an optional inclusive `date` |
| `/v1/macro/gdp?region=CN&quarter=2025Q4` | 0.10 | Nominal level, unit, real YoY percentage and scope |
| `/v1/macro/vintage?region=CN&year=2024&release=final` | 0.04 | Annual nominal GDP and real growth for `preliminary` or `final` |

```json
{
  "data": {"base":"USD","quote":"CNY","date":"2026-12-11","value":"6.6808","unit":"CNY per USD"},
  "provenance": {
    "source_name":"Federal Reserve · H.10",
    "source_url":"https://www.federalreserve.gov/releases/h10/hist/dat00_ch.htm",
    "as_of":"2026-12-11",
    "method":"H.10 spot rate, Chinese yuan per US dollar. Observation date, no interpolation. Snapshot released 2026-12-14.",
    "sample":false,
    "data_hash":"sha256:d053e371478dde87d087162a4d0f025a5ba8fbdb7115009ab9ab513ef246f54f"
  },
  "receipt":{"price_usdc":"0.01","endpoint":"/v1/fx/rate","settlement":"x402-stellar-testnet"}
}
```

### Use the agent separately

Run `npm run setup:testnet` and `npm start`. In a second terminal run the commands below. Only `buy` authorizes spending. Quote and buy accept inline query strings or `--params` overrides on the documented defaults.

```sh
npm run agent -- catalog
npm run agent -- quote /v1/fx/rate
npm run agent -- budget
npm run agent -- buy /v1/fx/history --params days=30
npm run agent -- ledger --limit 5
npm run --silent agent -- ledger --export csv > receipts.csv
npm run --silent agent -- ledger --export json > receipts.json
npm run --silent agent -- buy /v1/macro/gdp --json > proof.json
npm run audit -- proof.json --live
```

Use `--json` for application integration. Consume stdout only on exit 0. On refusal or failed verification the agent exits nonzero. The [brief generator](src/scripts/brief.ts) shows how to join three receipts, cross-check the FX endpoints and link each assertion to the source and payment. Use UTF-8 redirection in your shell, for example PowerShell 7 or CMD on Windows.

## Spending controls and receipts

1. The server validates the query. Official x402 middleware sends a 402 with `PAYMENT-REQUIRED`. Seller headers commit to the precise query and a blinded digest of the answer.
2. The buyer pins the configured seller, checks the signed quote, resource, network, USDC contract, sponsored fees, timeout, endpoint and price. It reserves budget in a SQLite write transaction before calling the official Soroban signer.
3. The agent sends `PAYMENT-SIGNATURE` and the original commitment. The facilitator verifies and settles. A successful response carries `PAYMENT-RESPONSE` and a seller signature binding the quote, payer and transaction hash.
4. The buyer recalculates the answer hash and verifies both signatures. A mismatch after payment stays charged, is flagged `hash_verified: false` and is withheld from machine output. The demo separately checks the successful transfer on Horizon.

[agent.policy.json](agent.policy.json) limits one call to 0.10 and one UTC day to 1.00 test USDC. Route caps are 0.01, 0.05, 0.10 and 0.04 in catalog order. The policy requires the provenance header. The agent always checks the signed response. Try `npm run agent -- buy /v1/private/data` for `✗ Rejected · Endpoint outside allowlist`. The ledger stores a refusal without a transaction ID.

The local buyer and read-only viewer share `receipts.db`. The viewer sums paid rows only. An ambiguous failure after a signed request remains `pending` and consumes the reserved daily budget. Check the public buyer address on Stellar Expert before another attempt. No automatic repayment or pending-row reconciliation is implemented.

To reproduce `data_hash`, recursively sort object keys by JavaScript string order, preserve array order, encode strings and primitives with `JSON.stringify`, join compactly with JSON punctuation and hash the UTF-8 bytes using SHA-256. Prefix lowercase hex with `sha256:`. Decimal fields are strings. The viewer recomputes this independently using Web Crypto. See [architecture and trust assumptions](docs/ARCHITECTURE.md).

## Network and safety

- Only `stellar:testnet`. USDC uses seven decimals, contract `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` and issuer `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`.
- The setup script creates three disposable test accounts locally, funds them via Friendbot, opens both trustlines and obtains 5 test USDC through a direct XLM path when buyer funds are below 1. Key material stays in ignored `.env`. Never paste a real account secret or share that file.
- Startup checks `/supported` on [OpenZeppelin](https://channels.openzeppelin.com/x402/testnet/supported) anonymously. HTTP 401 is expected when access requires a key. It next checks [Coinbase](https://www.x402.org/facilitator/supported) and otherwise uses the official in-process facilitator with the separate test sponsor. Force `VM_FACILITATOR=local` in `.env` to use that path. A [separate local-facilitator transfer](https://stellar.expert/explorer/testnet/tx/a08e164d85869966ad096c3c3a9c70f4cc23afdb9f95ffe7541433447f597071) tested the fallback. Switching occurs before a payment attempt.
- The app binds to 127.0.0.1. The viewer exposes purchase history including data and public keys to local readers. Keep the demo private. See the [Stellar guide](https://developers.stellar.org/docs/build/agentic-payments/x402/quickstart-guide) for protocol context.

## Coverage and roadmap

The product serves frozen public observations from [Federal Reserve H.10](https://www.federalreserve.gov/releases/h10/hist/dat00_ch.htm) and [NBS China, Table 1](https://www.stats.gov.cn/zwfwck/sjfb/202601/t20260120_1962349.html). The demo subset covers 299 USD/CNY observations from October 2025 through December 11, 2026, one preliminary quarterly release and both annual GDP releases linked above. `as_of` means the last observation date for FX and publication timestamp for GDP. Missing dates are skipped in history. The source checker compares values without changing the snapshot. Catalog placeholders are illustrative. The paid records use real observations.

Planned work includes scheduled source ingestion with revision history, independent seller identity, isolated signing services, multi-seller search, private tenant ledgers and recovery after lost responses. Mainnet is outside this prototype. Test credentials, local records and public testnet assets have no production role.
