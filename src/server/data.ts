import { vintages, vintagePath, calendar } from "../shared/releases.js";
import { readFileSync } from "node:fs";
import { declareDiscoveryExtension } from "@x402/extensions/bazaar";
import { hash, type Envelope, type Params } from "../shared/proof.js";

type Seed = Omit<Envelope["provenance"], "data_hash"> & {
  value: string;
  unit: string;
};
const fx: Seed[] = JSON.parse(readFileSync("data/fx_rates.json", "utf8"));
const [gdp]: Array<
  Seed & {
    region: string;
    quarter: string;
    real_yoy_pct: string;
    calibre_note: string;
  }
> = JSON.parse(readFileSync("data/macro_gdp.json", "utf8"));
const last = fx.at(-1)!;
type Product = {
  path: string;
  price_usdc: string;
  description: string;
  params: Params;
  fields: string[];
  source: Seed;
  frequency: string;
};
const pair = { base: "USD", quote: "CNY" };
const common = {
  source: last,
  frequency: "Daily observations · frozen snapshot",
};
export const products: Product[] = [
  {
    ...common,
    path: "/v1/fx/rate",
    price_usdc: "0.01",
    description:
      "Get the last USD/CNY observation or select an observation date.",
    params: pair,
    fields: ["base", "quote", "date", "value", "unit"],
  },
  {
    ...common,
    path: "/v1/fx/history",
    price_usdc: "0.05",
    description:
      "Get 1–90 published observations ending on or before a date. Skip missing days.",
    params: { ...pair, days: "30" },
    fields: ["base", "quote", "unit", "series"],
  },
  {
    path: "/v1/macro/gdp",
    price_usdc: "0.10",
    description: "Get quarterly GDP and real year-over-year growth.",
    params: { region: "CN", quarter: "2025Q4" },
    source: gdp,
    fields: [
      "region",
      "quarter",
      "value",
      "unit",
      "real_yoy_pct",
      "calibre_note",
    ],
    frequency: "Quarterly · frozen preliminary release",
  },
  {
    path: vintagePath,
    price_usdc: "0.04",
    params: { region: "CN", year: "2024", release: "final" },
    description:
      "Buy a specific annual GDP release as originally published. Use releases to select a vintage.",
    source: vintages.at(-1)!,
    fields: ["region", "year", "release", "value", "unit", "real_yoy_pct"],
    frequency: "Preliminary and final · frozen annual releases",
  },
];
export const catalog = products.map(({ source, fields, ...product }) => {
  const isFX = product.path.includes("/fx/");
  const properties: Record<string, unknown> = Object.fromEntries(
    Object.entries(product.params).map(([k, v]) => [
      k,
      k === "days"
        ? { type: "string", pattern: "^([1-9]|[1-8][0-9]|90)$" }
        : { type: "string", enum: [v] },
    ]),
  );
  if (isFX)
    properties.date = {
      type: "string",
      pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$",
      description:
        "Optional end date, " + fx[0].as_of + " through " + last.as_of,
    };
  if (product.path === vintagePath)
    properties.release = {
      type: "string",
      enum: calendar.map((r) => r.release),
    };
  const fieldSchema = Object.fromEntries(
    fields.map((k) => [
      k,
      k === "series"
        ? {
            type: "array",
            items: {
              type: "object",
              properties: {
                date: { type: "string" },
                value: { type: "string" },
              },
            },
          }
        : { type: "string" },
    ]),
  );
  const output = {
    type: "object",
    required: ["data", "receipt", "provenance"],
    properties: {
      data: { type: "object", properties: fieldSchema, required: fields },
      provenance: {
        type: "object",
        properties: Object.fromEntries(
          [
            "source_name",
            "source_url",
            "method",
            "as_of",
            "data_hash",
            "sample",
          ].map((x) => [x, { type: x === "sample" ? "boolean" : "string" }]),
        ),
      },
      receipt: {
        type: "object",
        properties: {
          price_usdc: { type: "string" },
          endpoint: { type: "string" },
          settlement: { type: "string" },
        },
      },
    },
  };
  const example = {
    data: Object.fromEntries(
      fields.map((k) => [
        k,
        k === "series"
          ? [{ date: "YYYY-MM-DD", value: "<decimal>" }]
          : (product.params[k] ?? "<" + k + ">"),
      ]),
    ),
    provenance: {
      source_name: source.source_name,
      source_url: source.source_url,
      as_of: source.as_of,
      method: source.method,
      sample: false,
      data_hash: "sha256:<digest>",
    },
    receipt: {
      price_usdc: product.price_usdc,
      endpoint: product.path,
      settlement: "x402-stellar-testnet",
    },
  };
  return {
    ...product,
    ...(product.path === vintagePath ? { releases: calendar } : {}),
    method: "GET",
    fields,
    source_name: source.source_name,
    source_url: source.source_url,
    as_of: source.as_of,
    discovery: declareDiscoveryExtension({
      input: product.params,
      inputSchema: {
        properties,
        required: Object.keys(product.params),
        additionalProperties: false,
      },
      output: { example, schema: output },
    }),
  };
});
export function resolve(path: string, q: Params): Envelope {
  const product = products.find((p) => p.path === path);
  if (!product) throw Error("Unknown product");
  const isFX = path.includes("/fx/");
  const keys = Object.keys(product.params);
  if (
    Object.keys(q).some((k) => !keys.includes(k) && !(isFX && k === "date")) ||
    keys.some(
      (k) =>
        k !== "days" &&
        !(path === vintagePath && k === "release") &&
        q[k] !== product.params[k],
    )
  )
    throw Error("Unsupported query. See /catalog.");
  let seed: Seed = gdp,
    data: Envelope["data"];
  if (isFX) {
    const date = q.date ?? last.as_of;
    if (
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      date < fx[0].as_of ||
      date > last.as_of ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      throw Error("Date outside snapshot");
    const series = fx.filter((row) => row.as_of <= date);
    seed = series.at(-1)!;
    if (path.endsWith("history")) {
      if (
        !/^([1-9]|[1-8][0-9]|90)$/.test(q.days) ||
        Number(q.days) > series.length
      )
        throw Error("Select 1–90 available observations");
      data = {
        ...pair,
        unit: seed.unit,
        series: series
          .slice(-Number(q.days))
          .map(({ as_of, value }) => ({ date: as_of, value })),
      };
    } else {
      if (seed.as_of !== date) throw Error("No observation on this date");
      data = { ...pair, date, value: seed.value, unit: seed.unit };
    }
  } else if (path === vintagePath) {
    const r = vintages.find(
      (r) =>
        r.release === q.release && r.year === q.year && r.region === q.region,
    );
    if (!r) throw Error("Unknown release");
    seed = r;
    const { region, year, release, value, unit, real_yoy_pct } = r;
    data = { region, year, release, value, unit, real_yoy_pct };
  } else {
    const { region, quarter, value, unit, real_yoy_pct, calibre_note } = gdp;
    data = { region, quarter, value, unit, real_yoy_pct, calibre_note };
  }
  const { source_name, source_url, as_of, method, sample } = seed;
  return {
    data,
    provenance: {
      source_name,
      source_url,
      as_of,
      method,
      sample,
      data_hash: hash(data),
    },
    receipt: {
      price_usdc: product.price_usdc,
      endpoint: path,
      settlement: "x402-stellar-testnet",
    },
  };
}
