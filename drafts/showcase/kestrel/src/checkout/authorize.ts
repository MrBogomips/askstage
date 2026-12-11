import { riskEngine, type RiskScore } from "../risk/client";
import { provider } from "../payments/provider";
import { ledger } from "../ledger";
import type { Basket, PaymentToken } from "./types";

const REFUSE_ABOVE = 0.8;

export type OneTapResult =
  | { kind: "confirmed"; orderId: string }
  | { kind: "refused"; reason: "risk" | "card" };

/**
 * Takes a one-tap order from the edge to a confirmed payment.
 * The risk check runs before the money moves (the inline option).
 */
export async function authorizeOneTap(basket: Basket, token: PaymentToken): Promise<OneTapResult> {
  const order = await priceBasket(basket);

  // Inline: score first, so a risky order never reaches the provider.
  const score: RiskScore = await riskEngine.score(order, { timeoutMs: 180 });
  if (score.value > REFUSE_ABOVE) {
    return { kind: "refused", reason: "risk" };
  }

  const auth = await provider.authorize({
    amount: order.total,
    currency: order.currency,
    token,
    idempotencyKey: order.id,
  });
  if (auth.status !== "authorized") {
    return { kind: "refused", reason: "card" };
  }

  // The ledger write does not hold the shopper: it is retried by the outbox.
  void ledger.append({ type: "OrderPaid", orderId: order.id, amount: order.total });

  return { kind: "confirmed", orderId: order.id };
}

async function priceBasket(basket: Basket) {
  // Prices, discounts and tax: see pricing.ts.
  return { id: basket.id, total: basket.total, currency: basket.currency };
}
