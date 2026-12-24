// The handler the second question cites, from the made-up project of the board's pictures (drafts/showcase/kestrel).
export const SOURCE_FILE = "src/checkout/authorize.ts";
export const SPEC_FILE = "docs/checkout-spec.md#the-risk-check";
/** The number of the first line shown. */
export const SOURCE_FROM = 16;

/** The lines each step cites. */
export const CITED = { price: "17", risk: "19-23", authorise: "25-33", confirm: "35-38" } as const;

export const SOURCE: readonly string[] = `export async function authorizeOneTap(basket: Basket, token: PaymentToken) {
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

  return { kind: "confirmed", orderId: order.id };`.split("\n");
