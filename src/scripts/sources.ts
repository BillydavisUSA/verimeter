import { sourceHtml as html } from "../shared/sourceFetch.js";
import { vintages } from "../shared/releases.js";
import { readFileSync } from "node:fs";
import { failure } from "../shared/config.js";

// Pin the publishers here. Never fetch a URL supplied by a receipt or a query.
const fed = "https://www.federalreserve.gov/releases/h10/hist/dat00_ch.htm";
const nbs =
  "https://www.stats.gov.cn/zwfwck/sjfb/202601/t20260120_1962349.html";
async function sources() {
  const urls = [
    "https://www.stats.gov.cn/sj/zxfb/202501/t20250118_1958363.html",
    "https://www.stats.gov.cn/sj/zxfb/202512/t20251226_1962144.html",
  ];
  const [rates, release, ...history] = await Promise.all([
    html(fed),
    html(nbs),
    ...urls.map((url) => html(url)),
  ]);
  const texts = history.map((s) =>
    s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "),
  );
  const original = texts[0].match(
    /四季度 全年 四季度 全年 GDP \d+ (\d+) [\d.]+ ([\d.]+)/,
  );
  const revised = texts[1].match(
    /现价总量为\s*(\d+)\s*亿元，比初步核算数减少\s*(\d+)\s*亿元；按不变价格计算，比上年增长\s*([\d.]+)/,
  );
  if (
    !original ||
    !revised ||
    original[1] !== vintages[0].value ||
    original[2] !== vintages[0].real_yoy_pct ||
    revised[1] !== vintages[1].value ||
    revised[3] !== vintages[1].real_yoy_pct ||
    BigInt(original[1]) - BigInt(revised[1]) !== BigInt(revised[2]) ||
    vintages.some(
      (v, i) =>
        v.source_url !== urls[i] ||
        !history[i].includes(
          v.as_of.slice(0, 16).replaceAll("-", "/").replace("T", " "),
        ),
    )
  )
    throw Error("NBS annual vintages differ or page markup changed");
  console.log(
    "✓ NBS China · both annual releases, publication times and revision matched",
  );
  const rows = JSON.parse(readFileSync("data/fx_rates.json", "utf8")) as Array<{
    as_of: string;
    value: string;
    source_url: string;
  }>;
  const months = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ");
  const published = new Map<string, string>();
  for (const m of rates.matchAll(
    /<th[^>]*>\s*(\d{1,2})-([A-Z]{3})-(\d{2})\s*<\/th>\s*<td[^>]*>\s*(\d+\.\d+)\s*<\/td>/gi,
  )) {
    const date =
      "20" +
      m[3] +
      "-" +
      String(months.indexOf(m[2]) + 1).padStart(2, "0") +
      "-" +
      m[1].padStart(2, "0");
    if (date >= rows[0].as_of && date <= rows.at(-1)!.as_of)
      published.set(date, m[4]);
  }
  if (
    rows.length !== published.size ||
    rows.some((r) => r.source_url !== fed || published.get(r.as_of) !== r.value)
  )
    throw Error(
      "H.10 snapshot differs or its table changed. Check the release before updating.",
    );
  console.log("✓ H.10 · " + published.size + " dated values matched");
  const [gdp] = JSON.parse(readFileSync("data/macro_gdp.json", "utf8"));
  const text = release.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const row = text.match(
    /四季度 全年 四季度 全年 GDP (\d+) \d+ ([\d.]+) [\d.]+/,
  );
  if (
    !row ||
    row[1] !== gdp.value ||
    row[2] !== gdp.real_yoy_pct ||
    gdp.source_url !== nbs ||
    !text.includes("2025 年四季度和全年")
  )
    throw Error("NBS release differs or its table changed.");
  console.log("✓ NBS China · Q4 nominal level and real growth matched");
}
sources().catch(failure);
