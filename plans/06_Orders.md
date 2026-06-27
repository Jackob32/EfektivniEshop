# Phase 6 — Orders

**Status:** PLANNED  
**Wave:** E (solo — integration heavy; needs P3 users + P4 lookups + P5 products + P1 patterns)  
**Branch:** `feat/p6-orders`  
**Depends on:** P1, P3, P4, P5 all merged into `integration/v2`

---

## Objective

Full order CRUD: typed embedded line-item snapshots, **atomic order numbering** (no races),
status flow with typed state references, Czech bank payment symbols, comments thread,
and bi-directional address handling (billing = delivery shortcut).

Discounts are **not applied here** (that's P7) but order totals are computed pre-discount
so P7 can wire in `computeOrderTotals()` cleanly.

---

## New files to create

```
models/order.ts                         # see schema below
schemas/order.ts                        # Zod: CreateOrder, UpdateOrder, OrderResponse,
                                        #   LineItem, OrderStatus enum
schemas/line-item.ts                    # denormalized product snapshot schema
services/order.ts                       # listOrders, getOrder, createOrder, updateOrder,
                                        #   deleteOrder, nextOrderCode, setOrderStatus,
                                        #   addComment, deleteComment
services/order-numbering.ts             # atomic $inc on settings.general.ordersCounter
app/api/orders/route.ts                 # GET (paginated + filterable) + POST
app/api/orders/[id]/route.ts            # GET + PUT + DELETE
app/api/orders/[id]/status/route.ts     # PUT → status transition
app/api/orders/[id]/comments/route.ts   # GET + POST + DELETE /:commentId
app/(dashboard)/orders/page.tsx         # order list (DataTable; shows code, status, price, date)
app/(dashboard)/orders/[id]/page.tsx    # order detail/edit (line items, addresses, status, comments)
app/(dashboard)/orders/new/page.tsx     # create order manually
test/api/orders.test.ts
test/api/order-comments.test.ts
test/services/order.test.ts             # includes numbering race test
test/services/order-numbering.test.ts
```

---

## Out of scope

- Discount application (P7 wires `computeOrderTotals()` into this service).
- Payment gateway integration (not in scope for admin tool).
- Email notifications.

---

## Reuse from legacy

- `server/models/order.js` → port fields. Fixes required during port:
  - `status` was `ref:'Statuses'` — fix to `ref:'State'` (or embed status name as string — choose
    embedded string with `stateId` ref as optional; see schema below).
  - `paymentType` field referenced in `order.read` populate but never existed in schema → add it
    properly as `payment: ObjectId ref Payment`.
  - `products[].image: Buffer` → `products[].imageUrl: string` (snapshot the URL, not the Buffer).
  - Remove `variablecode/constantcode/specificcode` renaming — keep Czech bank symbols as-is,
    they are valid domain fields.
- `server/controllers/order.js` → key logic to replicate:
  - Address-copy: if `deliveryAddress.same === true`, copy billingAddress fields into deliveryAddress.
  - `dateChanged` set on every update.
  - Products stored as denormalized snapshots (name, price, qty at time of order).
- `client/src/views/Orders/*` → screen structure; note existing screens have new/edit/show
  collapsed into one `NewOrder` component — replicate with a single order form page.

---

## Data model

```typescript
// models/order.ts
{
  _id: ObjectId,
  code: string (required, unique),          // auto-generated via atomic counter
  payed: boolean (default false),
  sent: boolean (default false),
  note: string,
  products: [{                              // denormalized snapshot at order time
    name: string,
    imageUrl: string,                       // URL (not Buffer)
    description: string,
    min_description: string,
    price: number (integer minor units),    // price at time of order
    date: Date,
    number: number (qty, ≥ 1),
    category: ObjectId[],
    code: string,
    pairprop: [{ prop: ObjectId, value: Mixed }]
  }],
  transport: ObjectId (ref Transport),
  payment: ObjectId (ref Payment),          // fixed: was missing from legacy schema
  user: ObjectId (ref User),
  deliveryAddress: Address (embedded),
  billingAddress: Address (embedded),
  dateCreated: Date (default now),
  dateChanged: Date (required),
  dateSent: Date,
  price: number (integer minor units),      // order total pre-discount
  status: ObjectId (ref State),             // fixed ref name
  statusName: string,                       // denormalized for display without populate
  variablecode: string,                     // Czech bank transfer symbols
  constantcode: string,
  specificcode: string,
  comments: [{                              // embedded comment thread
    _id: ObjectId,
    user: ObjectId (ref User),
    text: string (required),
    subject: string,
    createdAt: Date (default now)
  }],
  appliedDiscounts: []                      // empty array placeholder; P7 populates schema
}
```

### services/order-numbering.ts — atomic counter

```typescript
// Use findOneAndUpdate with $inc to get the next counter value atomically.
// Never read-then-write; that races under serverless concurrency.
export async function nextOrderCode(): Promise<string> {
  const settings = await SettingsGeneral.findOneAndUpdate(
    { table: 'general' },
    { $inc: { ordersCounter: 1 } },
    { new: true, upsert: true }
  );
  return String(settings.ordersCounter).padStart(6, '0');
}
```

### services/order.ts — order totals (pre-discount)

```typescript
// Compute price = sum of (lineItem.price * lineItem.number) for all line items.
// Store on order.price. P7 will call computeOrderTotals() over this and update with discounts.
```

---

## Acceptance criteria

- [ ] `POST /api/orders` generates a unique, incrementing `code` even under concurrent requests
  (test: fire 50 concurrent creates, assert 50 unique codes — use `Promise.all`).
- [ ] Order `price` = correct sum of `(lineItem.price * lineItem.number)` for all items.
- [ ] `deliveryAddress.same === true` → `deliveryAddress` is populated from `billingAddress` on
  create/update.
- [ ] `PUT /api/orders/:id/status` updates `status` ref + `statusName` + `dateChanged`.
- [ ] `status` references are populated on GET (returns `{ _id, name }` not just ObjectId).
- [ ] Comment CRUD on `/api/orders/:id/comments` works; comment is embedded in the order doc.
- [ ] Order list screen shows code, status, price (formatted CZK), date.
- [ ] Unauthenticated → 401. `carrier` can update status + add comments but cannot create/delete
  orders → enforce in service.
- [ ] Legacy proxy routes for `/api/orders` and `/api/stats` are **NOT yet removed** (stats is P8);
  only `/api/orders` proxy is removed.
- [ ] `tsc --noEmit` → 0 errors.
- [ ] `npm run lint` → 0 errors.
- [ ] `npm run test` → all order tests green (including concurrent-numbering test).

---

## Verify commands

```bash
npm run typecheck
npm run lint
npm run test -- test/api/orders test/api/order-comments test/services/order test/services/order-numbering
```

---

## Shared-file changes needed (report to leader at merge)

- `app/(dashboard)/nav.config.ts`: add "Objednávky" nav entry (top-level, primary).
- `lib/rbac.ts`: add resource `'orders'` and `'order-comments'` with carrier/seller/admin rules.

---

## Done = all acceptance criteria checked + worker rules 1-7 satisfied.
