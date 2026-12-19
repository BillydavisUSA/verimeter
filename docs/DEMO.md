# The revision demo

## Two minutes

Prepare with `npm ci` and `npm run review`. Open [the recorded run](http://127.0.0.1:4020/ledger). Keep the threshold at ¥134.85 trillion.

| Time | Action and narration |
| --- | --- |
| 0:00–0:20 | Select January. “My research agent flagged China’s 2024 GDP above this line. A December reviewer thinks the report was wrong. What could the agent actually cite in January?” |
| 0:20–0:40 | Open the NBS link and first payment. “The preliminary figure was ¥134.9084 trillion. The agent paid four test cents over x402 for a cited answer and a signed receipt.” |
| 0:40–0:55 | Click June. “The release is unchanged. The same receipt passes a fresh quote check. Same payment ID, zero additional spend.” |
| 0:55–1:15 | Click December. “The level fell by ¥101.8 billion. Growth stayed at 5%. Now the rule clears the flag.” Move the slider to show when the revision matters. |
| 1:15–1:43 | Click **Change one digit**. Restore and select **Check Horizon**. “The seller recorded a digest of both receipts on Stellar. Anyone with the bundle can compare it. The statistics agency remains the source.” |
| 1:43–2:00 | Open **Receipt ledger** and select **Rejected**. “This second run shows the spending limit in action. A research team can trace its answer, its cost and the decision to stop.” |

## Five minutes

Use the first two minutes above. Before the talk, run `npm run demo:revision` with the review server stopped and then `npm run review -- --latest`. Make clear these are present-day testnet purchases of historical releases.

- **2:00–3:00** Show the two distinct transfer IDs in `exports/revision.json`. Open the third transaction and point to the seller, memo and data entry. Explain why anchoring a digest still requires independent source checks.
- **3:00–4:00** Run `npm run audit -- exports/revision.json --tamper --live`. The altered number has a recomputed data hash. The signed commitment and anchored bundle still expose it. If Horizon is unavailable, omit `--live` and identify the result as an offline check.
- **4:00–5:00** Show `agent.policy.json` and the free catalog. Explain why a research desk might pay for citation history. The next pilot would measure time spent reviewing corrections and the share of claims with reproducible sources.

---

# Original spending demo

## Prepare

Run `npm ci`. Start `npm run demo` shortly before presenting so the audience can see real ledger closes without waiting for account provisioning. Keep the terminal and [ledger](http://127.0.0.1:4020/ledger) side by side. Use `npm run audit -- exports/latest.json --live` from another terminal after the demo finishes.

If a public service is unavailable, stop the local server and use `npm run review`. Select **Receipt ledger** and call it a **recorded testnet run**. The viewer checks the included evidence offline. A new demo spends test tokens again. Keep the old run available for comparison.

## Two minutes

| Time | Action and narration |
| --- | --- |
| 0:00–0:20 | Open the research note. “An agent reports China's Q4 growth as 4.5%. A reviewer asks which release it used, whether the answer changed and what the lookup cost.” |
| 0:20–0:40 | Show the free catalog and the 402 quote. “A query costs one, five or ten test cents. The agent checks its own price ceiling, the recipient and the signed commitment before authorizing anything.” |
| 0:40–1:05 | Open the GDP receipt. “The quarterly and annual columns are adjacent. Here are the current-price level, constant-price growth rate and the exact NBS table.” Open the transaction link and point out 0.10 USDC. |
| 1:05–1:30 | Select the FX history. Edit the final digit in the browser. Press **Verify hash**, then **Reset**. “Even a tiny edit is visible. The original receipt never changes.” |
| 1:30–1:50 | Select **Rejected**. “For this request we tightened the cap to zero. The agent stopped before signing. Three payments cost 0.16 test USDC, and the fourth has no transaction.” |
| 1:50–2:00 | Show the verified note. “The next reviewer can check it without buying those answers again.” |

## Five minutes

**0:00–0:45 · Open with the market problem.** Show the NBS row. Point out the two growth figures and ask which one belongs to Q4. Explain why retaining the vintage matters for later reviews. The initial users are teams running data-heavy research agents.

**0:45–1:30 · Show discovery and policy.** Run `npm run agent -- catalog`, `npm run agent -- quote /v1/fx/history` and `npm run agent -- budget`. No payment occurs. Show the daily cap and the independent route ceilings.

**1:30–2:30 · Follow one real payment.** Show the successful terminal output and open the corresponding Stellar Expert transaction. Explain that the buyer signs a Soroban authorization entry and the facilitator sponsors network fees. In the ledger, expand the signed commitment to show what the seller fixed before payment.

**2:30–3:25 · Verify the answer.** Change the final FX observation and restore it. Save the proof as JSON. Run `npm run audit -- <downloaded-file> --live` using its actual path. Explain how the seller signs the association between answer and transaction, while Stellar confirms the token transfer.

**3:25–4:05 · Exercise the controls.** Show the budget refusal. Run `npm run agent -- buy /v1/private/data`. It must exit nonzero, and the viewer will show another rejected row on refresh. The paid total stays unchanged.

**4:05–5:00 · Produce a usable deliverable.** Run `npm run brief -- exports/latest.json`. Point out the two dates, the FX move and the distinct GDP scope. Run `npm run sources` to compare the snapshot with both publishers if network access permits. Close with one limitation and a testable next step. The pilot uses frozen releases. A publishing partner could test whether versioned receipts cut review time when releases are revised.

## Questions to anticipate

**Does the chain establish GDP accuracy?** The chain records the USDC transfer. The seller signs what was returned. The independent source check compares the figures to the public releases.

**What if a signed request times out?** The reservation stays pending for that UTC day. Inspect the buyer history before retrying. This avoids automatically paying twice.

**Why use a payment protocol for free public data?** The paid service packages discovery, normalization, versioning and reviewable evidence. The public source remains linked and accessible.
