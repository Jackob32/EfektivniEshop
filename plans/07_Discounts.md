# Phase 7 — Discounts + Pricing Engine

**Status:** PLANNED  
**Wave:** F (parallel with P8 — disjoint files)  
**Branch:** `feat/p7-discounts`  
**Depends on:** P6 (order totals + order model must exist on `integration/v2`)

---

## Objective

Build the pricing engine that the legacy app always lacked — `services/pricing.ts` — and
wire it into order totals. Discounts exist in the DB (model ported from legacy) but have
never been applied to any order or price. This phase fixes that.

This is the highest-risk domain: stacking rules, gift/shipping discount types, VAT interaction,
and coupon-limit atomicity all require careful spec and test coverage.

---

## New files to create

```
models/discount.ts                        # port from legacy (see schema)
schemas/discount.ts                       # Zod: CreateDiscount, UpdateDiscount, DiscountResponse,
                                          #   AppliedDiscount
services/pricing.ts                       # computeOrderTotals() — the core engine
services/discount.ts                      # listDiscounts, getDiscount, createDiscount,
                                          #   updateDiscount, deleteDiscount, redeemCoupon
app/api/discounts/route.ts                # GET + POST
app/api/discounts/[id]/route.ts           # GET + PUT + DELETE
app/api/orders/[id]/apply-discount/route.ts  # POST { code } → apply coupon to order
app/(dashboard)/discounts/page.tsx        # discount list (DataTable)
app/(dashboard)/discounts/new/page.tsx    # create form
app/(dashboard)/discounts/[id]/page.tsx   # edit form
test/api/discounts.test.ts
test/services/pricing.test.ts             # heavy matrix — see acceptance criteria
test/services/discount.test.ts
```

---

## Out of scope

- Payment gateway coupon validation.
- Customer-facing coupon entry (this is admin only; coupon can be applied manually by admin).

---

## Reuse from legacy

- `server/models/discount.js` → port all fields exactly:
  ```
  targetid: ObjectId, target: enum[product,category,all],
  type: enum[link,coupon,all], validity: {from, to},
  canStack: boolean, discount: Number (→ integer minor units or percent integer),
  discountType: enum[percent,number,gift,shipping], limit: Number
  ```
  `discountType = 'percent'`: `discount` is 0–100 integer.
  `discountType = 'number'`: `discount` is integer minor units (haléř).
  `discountType = 'gift'`: `discount` is the gift value in minor units.
  `discountType = 'shipping'`: discount applies to transport cost (0 = free shipping).
- `server/controllers/discount.js` → plain CRUD only; all pricing logic is net-new.

---

## services/pricing.ts — specification

```typescript
export interface PricingInput {
  lineItems: LineItem[];          // price + qty per item
  transport: { price: number };   // transport cost in minor units
  appliedCouponCodes: string[];   // coupon codes to apply
  settings: { fee: number };      // VAT % integer (e.g. 21)
}

export interface PricingOutput {
  subtotal: number;               // sum of lineItems (minor units, pre-discount pre-VAT)
  discountAmount: number;         // total discount applied (minor units)
  shippingCost: number;           // transport price after shipping discounts
  vatAmount: number;              // VAT on (subtotal - discountAmount)
  total: number;                  // final order total (minor units)
  appliedDiscounts: AppliedDiscount[];  // audit trail stored on order
}

export async function computeOrderTotals(input: PricingInput): Promise<PricingOutput>
```

### Pricing rules (implement in this order, test each)

1. **Scope filtering:** find all active discounts (valid within current date) matching target
   (product/category/all) and type (link/coupon/all). For `coupon` type, only those whose `code`
   is in `appliedCouponCodes`.
2. **Stacking:** if `canStack = false` on any discount, apply only the single highest-value discount.
   If all have `canStack = true`, apply all.
3. **discountType application:**
   - `percent`: `discountAmount += subtotal * (discount / 100)`.
   - `number`: `discountAmount += discount` (flat minor-unit deduction).
   - `gift`: product(s) marked as gift (zero price) — not implemented in this phase, document as TODO.
   - `shipping`: `shippingCost = max(0, shippingCost - discount)`.
4. **Limit check:** before applying a coupon discount, check `discount.limit > 0`. After applying,
   atomically decrement `limit` via `findOneAndUpdate({ _id, limit: { $gt: 0 } }, { $inc: { limit: -1 } })`.
   If the document is not found (limit = 0), reject with "Coupon limit reached".
5. **VAT:** applied to `(subtotal - discountAmount)`. `vatAmount = Math.round((subtotal - discountAmount) * settings.fee / 100)`.
6. `total = subtotal - discountAmount + vatAmount + shippingCost`.

### Wiring into orders (P6 integration)

Add a call to `computeOrderTotals()` in `services/order.ts: createOrder()` and `updateOrder()`.
Store `appliedDiscounts` array on the order document (the field placeholder exists from P6).
Update `order.price` to the final `total`.

---

## Acceptance criteria

- [ ] Discount CRUD via route handlers works.
- [ ] `POST /api/orders/:id/apply-discount` with valid coupon → applies, decrements `limit`,
  updates `order.price` and `order.appliedDiscounts`.
- [ ] `POST /api/orders/:id/apply-discount` when `limit = 0` → 400 "Coupon limit reached".
- [ ] **Pricing test matrix** in `test/services/pricing.test.ts`:
  - [ ] Percent discount (20% off): correct amount.
  - [ ] Number discount (flat 500 Kč off): correct amount.
  - [ ] Shipping discount (free shipping): `shippingCost = 0`.
  - [ ] `canStack = false` with two discounts: only highest-value applied.
  - [ ] `canStack = true` with two discounts: both applied.
  - [ ] Expired discount (validity.to in past): not applied.
  - [ ] Coupon limit atomicity: 2 concurrent redemptions with `limit = 1` → exactly 1 succeeds,
    1 gets "limit reached" (use `Promise.all`).
  - [ ] VAT calculation: correct to the cent (integer math, no float rounding errors).
  - [ ] `total` = subtotal - discount + VAT + shipping (verified formula).
- [ ] Legacy proxy route for `/api/discounts` is **removed**.
- [ ] `tsc --noEmit` → 0 errors.
- [ ] `npm run lint` → 0 errors.
- [ ] `npm run test` → all pricing + discount tests green.

---

## Verify commands

```bash
npm run typecheck
npm run lint
npm run test -- test/api/discounts test/services/pricing test/services/discount
```

---

## Shared-file changes needed (report to leader at merge)

- `app/(dashboard)/nav.config.ts`: add "Slevy" (Discounts) nav entry.
- `lib/rbac.ts`: add resource `'discounts'`.

---

## Done = all acceptance criteria checked + worker rules 1-7 satisfied.
