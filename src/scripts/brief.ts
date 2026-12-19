import { readEvidence } from "../shared/evidence.js";
import { explorer, failure } from "../shared/config.js";
import { canonical } from "../shared/proof.js";
import { resolve } from "../server/data.js";
import { total } from "../agent/ledger.js";
import { amount } from "../shared/money.js";

// Deterministic downstream consumer. Reject substitutions before writing a single sentence.
function brief() {
  const { rows } = readEvidence(process.argv[2] || "docs/evidence.json");
  const responses = rows.slice(0, 3).map((r) => {
    const envelope = r.proof!.envelope;
    if (canonical(envelope) !== canonical(resolve(r.endpoint, r.params)))
      throw Error("Reply differs from frozen source snapshot");
    return envelope.data;
  });
  const [rate, history, gdp] = responses;
  const series = history.series as Array<{ date: string; value: string }>;
  const first = series[0],
    last = series.at(-1)!;
  if (last.date !== rate.date || last.value !== rate.value)
    throw Error("Series and spot quote disagree");
  const difference =
    BigInt(last.value.replace(".", "")) - BigInt(first.value.replace(".", ""));
  const abs = difference < 0n ? -difference : difference;
  const move =
    (difference < 0n ? "−" : "+") +
    String(abs / 10000n) +
    "." +
    String(abs % 10000n).padStart(4, "0");
  const cite = (i: number) =>
    "[" +
    rows[i].source_name +
    "](" +
    rows[i].proof!.envelope.provenance.source_url +
    ") · [receipt " +
    (i + 1) +
    "](" +
    explorer(rows[i].tx_hash!) +
    ")";
  console.log(
    [
      "# China | Research note",
      "The Federal Reserve reported " +
        rate.value +
        " CNY per USD on " +
        rate.date +
        ". " +
        cite(0),
      "Across " +
        series.length +
        " published observations from " +
        first.date +
        " to " +
        last.date +
        ", the rate moved from " +
        first.value +
        " to " +
        last.value +
        " (" +
        move +
        " CNY per USD). " +
        cite(1),
      "China’s preliminary " +
        gdp.quarter +
        " GDP was " +
        (BigInt(String(gdp.value)) * 100000000n).toLocaleString("en-US") +
        " CNY at current prices. Real output grew " +
        gdp.real_yoy_pct +
        "% year over year. " +
        cite(2),
      "These observations cover different periods. No currency conversion was applied to GDP.",
      "Evidence cost · " +
        amount(total(rows)) +
        " test USDC across three paid queries. This note reused the receipts without another purchase.",
    ].join("\n\n"),
  );
}
try {
  brief();
} catch (e) {
  failure(e);
}
