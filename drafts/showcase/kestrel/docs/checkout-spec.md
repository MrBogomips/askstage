# One-tap checkout · spec, draft 4

Kestrel Checkout lets a returning shopper pay with one tap: the saved card, the saved address, no form. This draft settles the flow; the open question is where the risk check runs.

## Goals

- A returning shopper pays in **one tap**, from the product page or the basket.
- The confirmation shows in **under 800 ms** at p95, on a 4G connection.
- No more than **0.2 %** of one-tap orders are refunded for fraud.

## The flow

1. The app posts the basket and the shopper's payment token to the edge.
2. The checkout service checks the basket, prices it and asks for a risk score.
3. The payment provider authorises the amount on the saved card.
4. The ledger records `OrderPaid`; the app shows the confirmation.

## The risk check

The risk engine scores each order from 0 (safe) to 1 (fraud). Above **0.8** the order is refused.

| Option | p95 to confirmation | Fraud caught before the money moves | What the shopper may see |
|---|---|---|---|
| Inline: score, then authorise | 820 ms | all | a slower confirmation |
| Deferred: authorise, then score | 640 ms | none: voided after | "Order cancelled", for about 0.4 % of orders |

## Out of scope

- Guest checkout: one tap needs a saved card.
- Split payments and instalments: they come with the instalments epic.
