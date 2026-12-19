import { test } from "node:test";
import assert from "node:assert/strict";
import { sourceHtml } from "../src/shared/sourceFetch.js";
const url = "https://publisher.invalid";
test("Recover after 503 and transport error, respecting retry advice", async () => {
  const pauses: number[] = [];
  let n = 0;
  const value = await sourceHtml(
    url,
    async () => {
      n++;
      if (n === 1)
        return new Response(null, {
          status: 503,
          headers: { "Retry-After": "2" },
        });
      if (n === 2) throw Error("temporary");
      return new Response("official release");
    },
    async (ms) => {
      pauses.push(ms);
    },
  );
  assert.deepEqual(pauses, [2000, 3000]);
  assert.equal(value, "official release");
});
test("Stop after three transient failures and never retry missing content", async () => {
  for (const status of [503, 404]) {
    let calls = 0;
    await assert.rejects(
      sourceHtml(
        url,
        async () => {
          calls++;
          return new Response(null, { status });
        },
        async () => {},
      ),
      new RegExp("HTTP " + status),
    );
    assert.equal(calls, status === 503 ? 3 : 1);
  }
});
