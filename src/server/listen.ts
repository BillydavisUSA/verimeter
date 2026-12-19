import { Ledger } from "../agent/ledger.js";
import { policy } from "../agent/policy.js";
import { createApp } from "./app.js";
import { select } from "./facilitator.js";
import { PORT, ORIGIN, wallet } from "../shared/config.js";
export async function start() {
  const f = await select();
  const db = new Ledger();
  const app = await createApp(wallet("SELLER"), f, () => ({
    rows: db.rows(),
    budget: db.summary(policy()),
  }));
  const server = app.listen(PORT, "127.0.0.1");
  await new Promise<void>((resolve, reject) =>
    server.once("listening", resolve).once("error", reject),
  );
  console.log("✓ " + f.name + " · " + ORIGIN + "/ledger");
  server.on("close", () => db.db.close());
  return server;
}
