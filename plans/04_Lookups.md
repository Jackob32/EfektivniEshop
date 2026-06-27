# Phase 4 — Lookups (Transports, Payments, Order States)

**Status:** PLANNED  
**Wave:** C (parallel — disjoint files from P2 + P3)  
**Branch:** `feat/p4-lookups`  
**Depends on:** P1 (data-table, form, query layer patterns must exist on `integration/v2`)

---

## Objective

Three small CRUD domains that orders depend on: shipping methods (transports),
payment methods (payments), and order status types (states). These are simple
lookup tables — build them all in one focused phase so orders (P6) can reference them.

---

## New files to create

```
models/transport.ts
models/payment.ts
models/state.ts
schemas/transport.ts
schemas/payment.ts
schemas/state.ts
services/transport.ts           # listTransports, createTransport, updateTransport, deleteTransport
services/payment.ts
services/state.ts
app/api/transports/route.ts     # GET + POST
app/api/transports/[id]/route.ts # GET + PUT + DELETE
app/api/payments/route.ts
app/api/payments/[id]/route.ts
app/api/states/route.ts
app/api/states/[id]/route.ts
app/(dashboard)/settings/transports/page.tsx
app/(dashboard)/settings/payments/page.tsx
app/(dashboard)/settings/states/page.tsx
test/api/transports.test.ts
test/api/payments.test.ts
test/api/states.test.ts
```

---

## Out of scope

- Order references to these lookups (wired in P6).
- Shipping cost calculation logic (that's in the pricing service, P7).

---

## Reuse from legacy

- `server/models/transport.js` → fields: name, description, price, deliverytime. Port to TS.
  `price` → **integer minor units** (haléř). Legacy uses `Number` (float risk) — fix on port.
- `server/models/payment.js` → fields: name, description.
- `server/models/state.js` → fields: name (unique). Represents order status labels.
- `server/controllers/transport.js`, `payment.js`, `state.js` → simple CRUD; note legacy bugs:
  - transport delete/update uses `.name` not `._id` — rewrite to use `_id`.
  - state delete uses `.name` not `._id` — rewrite to use `_id`.
  - All three have the double-`next(err)` / missing-`return` bug — do not replicate.

---

## Implementation notes

### Money: transport.price

```typescript
// schemas/transport.ts
price: z.number().int().min(0)  // integer haléř, not float
// Display in UI as formatted CZK (divide by 100 for display, multiply on save)
```

### Delete safety

- Transport: check if any orders reference this transport before deleting.
  If yes → 409 Conflict with count. (Orders are not yet ported in P4, so skip this check
  here — add a `TODO: check order refs in P6` comment and return 204 for now.)
- Payment: same pattern.
- State: same pattern.

### RBAC

Only `admin` can create/update/delete lookup values. `seller` and `carrier` get read-only.

---

## Acceptance criteria

- [ ] All three resources support full CRUD via their route handlers.
- [ ] `transport.price` is stored and returned as integer minor units.
- [ ] Delete by `_id` (not by name — fixing legacy bug).
- [ ] Unauthenticated → 401. Non-admin write → 403. Invalid body → 400 with Zod error.
- [ ] Legacy proxy routes for `/api/transports`, `/api/payments`, `/api/states` are **removed**.
- [ ] `tsc --noEmit` → 0 errors.
- [ ] `npm run lint` → 0 errors.
- [ ] `npm run test` → all lookup tests green.

---

## Verify commands

```bash
npm run typecheck
npm run lint
npm run test -- test/api/transports test/api/payments test/api/states
```

---

## Shared-file changes needed (report to leader at merge)

- `app/(dashboard)/nav.config.ts`: add "Dopravci", "Platební metody", "Stavy objednávek"
  nav entries under Settings group.
- `lib/rbac.ts`: add resources `'transports'`, `'payments'`, `'states'`.

---

## Done = all acceptance criteria checked + worker rules 1-7 satisfied.
