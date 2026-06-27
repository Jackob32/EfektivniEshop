# Phase 5 — Products (+ Image Migration)

**Status:** PLANNED  
**Wave:** D (solo-ish — needs P2 categories flat model + P4 lookups)  
**Branch:** `feat/p5-products`  
**Depends on:** P2 (flat category IDs), P4 (props models), P1 (patterns)

---

## Objective

Full product CRUD with TypeScript-strict models, integer prices, and images stored
as Vercel Blob URLs (not Buffer-in-Mongo). Includes the one-off image migration script.
Consolidates the two legacy product forms (`NewProduct` and `NewProduct2`) into one.

---

## New files to create

```
models/product.ts                         # see schema below
schemas/product.ts                        # Zod: CreateProduct, UpdateProduct, ProductResponse
services/product.ts                       # listProducts, getProduct, createProduct,
                                          #   updateProduct, deleteProduct, createProps
app/api/products/route.ts                 # GET (paginated + filterable) + POST
app/api/products/[id]/route.ts            # GET + PUT + DELETE
app/(dashboard)/products/page.tsx         # product list (DataTable with image thumbnail)
app/(dashboard)/products/new/page.tsx     # create form
app/(dashboard)/products/[id]/page.tsx    # edit form
scripts/migrate-images.ts                 # exports product.image Buffers → Vercel Blob
                                          #   + sets product.imageUrl, unsets image Buffer
test/api/products.test.ts
test/services/product.test.ts
```

---

## Out of scope

- Order line-item snapshots (products are referenced/snapshotted in P6).
- Discount application (P7).
- The legacy `related` product field — keep in model but do not build a UI for it in this phase.

---

## Reuse from legacy

- `server/models/product.js` → port fields: `name` (unique), `description`, `min_description`,
  `visible`, `price` (→ integer minor units), `date`, `count` (stock), `category` (now refs flat
  Category IDs), `code`, `pairprop` (prop+value pairs), `related`.
  Drop `image{data:Buffer, contentType}` → replaced by `imageUrl: string`.
- `server/controllers/product.js` → on create/update, `req.body.NewProps` generates new Props and
  merges into `pairprop`. Replicate this in `services/product.ts: createProps()`.
- `client/src/views/Products/NewProduct/` → canonical form structure (not `NewProduct2/`).
  `NewProduct2/` is dropped.

---

## Data model

```typescript
// models/product.ts
{
  _id: ObjectId,
  name: string (required, unique),
  imageUrl: string,                   // Vercel Blob URL (replaces image Buffer)
  description: string,
  min_description: string,
  visible: boolean (default false),
  price: number (integer, minor units, ≥ 0),
  date: Date (default now),
  count: number (integer, stock ≥ 0),
  category: ObjectId[] (ref Category),
  code: string,
  pairprop: [{ prop: ObjectId (ref Prop), value: Mixed }],
  related: ObjectId[] (ref Product)
}
```

### Props creation on product save

When a product form includes `newProps: [{ name, type, measurement, help, value }]`:
1. Bulk-create each as a new `Prop` document.
2. Append `{ prop: newPropId, value }` to `pairprop`.
3. Return the updated product with `pairprop` populated.

### Integer prices

```typescript
// schemas/product.ts
price: z.number().int().min(0)  // haléř
count: z.number().int().min(0)
```

All price inputs in the UI display in CZK (divide by 100), save as haléř (multiply by 100).

### scripts/migrate-images.ts

```
1. Find all Products where image.data exists (Buffer-in-Mongo).
2. For each: upload Buffer to Vercel Blob as `products/{id}.{ext}`, get URL.
3. $set imageUrl = URL, $unset image on the product doc.
4. Log progress. Idempotent (skip if imageUrl already set).
5. Warn about 16MB BSON doc limit — skip docs over 14MB with a log entry.
```

---

## Acceptance criteria

- [ ] Product CRUD via route handlers works end-to-end.
- [ ] `price` and `count` are stored and returned as integers.
- [ ] `imageUrl` is a string URL; no `image.data` Buffer in any response.
- [ ] Creating a product with `newProps` creates Prop docs and links them in `pairprop`.
- [ ] Category filter on `GET /api/products?category=<id>` works.
- [ ] Product list screen shows image thumbnails, search, pagination.
- [ ] `scripts/migrate-images.ts --dry-run` runs without writes, logs the plan.
- [ ] Legacy `NewProduct2` directory is deleted.
- [ ] Legacy proxy route for `/api/products` is **removed**.
- [ ] `tsc --noEmit` → 0 errors.
- [ ] `npm run lint` → 0 errors.
- [ ] `npm run test` → all product tests green.

---

## Verify commands

```bash
npm run typecheck
npm run lint
npm run test -- test/api/products test/services/product
```

---

## Shared-file changes needed (report to leader at merge)

- `app/(dashboard)/nav.config.ts`: add "Produkty" nav entry.
- `lib/rbac.ts`: add resource `'products'`.

---

## Done = all acceptance criteria checked + worker rules 1-7 satisfied.
