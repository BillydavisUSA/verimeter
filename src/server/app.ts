import express from "express";
import onHeaders from "on-headers";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { type RoutesConfig, type FacilitatorClient } from "@x402/core/server";
import { decodePaymentResponseHeader } from "@x402/core/http";
import { ExactStellarScheme } from "@x402/stellar/exact/server";
import { Keypair } from "@stellar/stellar-sdk";
import { catalog, resolve } from "./data.js";
import { NETWORK, CONTRACT, ORIGIN } from "../shared/config.js";
import { offer, digest } from "../shared/proof.js";
import { units } from "../shared/money.js";
import { join } from "node:path";

export async function createApp(
  seller: Keypair,
  facilitator: { name: string; client: FacilitatorClient },
  receipts: () => unknown,
) {
  const app = express();
  app
    .disable("x-powered-by")
    .disable("etag")
    .enable("case sensitive routing")
    .enable("strict routing");
  app.use((req, res, next) => {
    res.set({
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy":
        "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    });
    if (req.method !== "GET") {
      res.status(405).json({ error: "GET only" });
      return;
    }
    next();
  });
  app.get("/", (_, res) => res.redirect("/ledger"));
  app.get("/health", (_, res) =>
    res.json({
      ok: true,
      version: "2.0.0",
      network: NETWORK,
      facilitator: facilitator.name,
      payee: seller.publicKey(),
    }),
  );
  app.get("/catalog", (_, res) =>
    res.json({ network: NETWORK, asset: CONTRACT, endpoints: catalog }),
  );
  app.get("/ledger", (_, res) =>
    res.sendFile(join(process.cwd(), "src/server/ledger.html")),
  );
  app.get("/api/receipts", (_, res) => res.json(receipts()));
  const routes: RoutesConfig = {};
  for (const p of catalog) {
    routes["GET " + p.path] = {
      accepts: {
        scheme: "exact",
        network: NETWORK,
        payTo: seller.publicKey(),
        price: { asset: CONTRACT, amount: String(units(p.price_usdc)) },
        maxTimeoutSeconds: 180,
      },
      resource: ORIGIN + p.path,
      description: p.description,
      mimeType: "application/json",
      extensions: p.discovery,
      unpaidResponseBody: (ctx) => ({
        contentType: "application/json",
        body: {
          error: ctx.adapter.getHeader("payment-signature")
            ? "Payment rejected. Check asset, amount and expiration."
            : "Payment required",
        },
      }),
      settlementFailedResponseBody: () => ({
        contentType: "application/json",
        body: { error: "Settlement failed. Reconcile before retry." },
      }),
    };
  }
  const server = new x402ResourceServer(facilitator.client).register(
    NETWORK,
    new ExactStellarScheme(),
  );
  await server.initialize();
  const gate = paymentMiddleware(routes, server, undefined, undefined, false);
  for (const p of catalog) {
    app.get(
      p.path,
      (req, res, next) => {
        const params = Object.fromEntries(
          new URL(req.originalUrl, ORIGIN).searchParams,
        );
        if (
          req.path !== p.path ||
          Object.values(req.query).some((v) => typeof v !== "string")
        ) {
          res.status(400).json({ error: "Ambiguous query" });
          return;
        }
        try {
          const envelope = resolve(p.path, params);
          const { claim, salt, quote_sig } = offer(seller, params, envelope);
          res.locals.envelope = envelope;
          res.set({
            "VM-Commitment": claim.commitment,
            "VM-Quote": quote_sig,
            "VM-Provenance": "sha256-v1",
          });
          if (
            req.get("VM-Commitment") &&
            req.get("VM-Commitment") !== claim.commitment
          ) {
            res.status(409).json({ error: "Snapshot changed. Quote again." });
            return;
          }
          // The x402 adapter buffers the body and sets PAYMENT-RESPONSE only after settlement.
          onHeaders(res, () => {
            const raw = res.getHeader("payment-response");
            if (res.statusCode !== 200 || typeof raw !== "string") return;
            const settled = decodePaymentResponseHeader(raw);
            if (
              settled.success &&
              settled.payer &&
              settled.network === NETWORK
            ) {
              const signature = seller.sign(
                digest("paid", {
                  claim,
                  tx_hash: settled.transaction,
                  payer: settled.payer,
                }),
              );
              res.set({
                "VM-Salt": salt,
                "VM-Signature": Buffer.from(signature).toString("base64"),
              });
            }
          });
          next();
        } catch {
          res.status(400).json({
            error:
              "Unsupported parameters or missing observation. See /catalog.",
          });
        }
      },
      gate,
      (_, res) => res.json(res.locals.envelope),
    );
  }
  app.use((_, res) => res.status(404).json({ error: "Unknown endpoint" }));
  const error: express.ErrorRequestHandler = (_e, _req, res, _next) => {
    res.status(502).json({ error: "Payment service unavailable" });
  };
  app.use(error);
  return app;
}
