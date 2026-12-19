import { setTimeout as sleep } from "node:timers/promises";
// Read-only publisher checks. Never retry a payment or a changed data assertion.
export async function sourceHtml(
  url: string,
  request: typeof fetch = fetch,
  wait: (ms: number) => Promise<void> = sleep,
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let response: Response;
    try {
      response = await request(url, {
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      });
      if (response.ok) return await response.text();
    } catch (error) {
      if (attempt === 2)
        throw new Error(url + " unavailable after 3 attempts", {
          cause: error,
        });
      await wait(1500 * 2 ** attempt);
      continue;
    }
    await response.body?.cancel();
    if (attempt === 2 || ![408, 500, 502, 503, 504].includes(response.status))
      throw Error(url + " HTTP " + response.status);
    const advice = response.headers.get("retry-after");
    const delay =
      advice === null
        ? 0
        : /^\d+$/.test(advice)
          ? Number(advice) * 1000
          : Date.parse(advice) - Date.now();
    if (delay > 30000)
      throw Error(url + " HTTP " + response.status + " · retry later");
    await wait(Math.max(1500 * 2 ** attempt, delay || 0));
  }
  throw Error("Unreachable");
}
