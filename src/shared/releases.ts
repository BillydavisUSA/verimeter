import { readFileSync } from "node:fs";
import type { Envelope } from "./proof.js";
export type Release = Omit<Envelope["provenance"], "data_hash"> & {
  region: string;
  year: string;
  value: string;
  real_yoy_pct: string;
  unit: string;
  release: string;
};
export const vintages: Release[] = JSON.parse(
  readFileSync("data/gdp_releases.json", "utf8"),
);
export const vintagePath = "/v1/macro/vintage";
export const calendar = vintages.map(
  ({ region, year, release, as_of, source_url }) => ({
    region,
    year,
    release,
    as_of,
    source_url,
  }),
);
// The cutoff is the end of a publishing day in China, never the purchase date.
export function asOf(date: string) {
  if (
    !/^\d{4}-\d\d-\d\d$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    throw Error("Invalid cutoff date");
  const record = calendar.filter((r) => r.as_of.slice(0, 10) <= date).at(-1);
  if (!record) throw Error("No release available by this date");
  return { region: record.region, year: record.year, release: record.release };
}
