# Phase 2 — Categories

**Status:** PLANNED  
**Wave:** C (parallel — disjoint files from P3 + P4)  
**Branch:** `feat/p2-categories`  
**Depends on:** P1 (data-table, form, query layer patterns must exist on `integration/v2`)

---

## Objective

Replace the legacy recursive single-document category tree with a flat
`parentId` + materialized-path model. Ship the API, a tree editor UI,
and the backfill script. Products will reference the new flat IDs after P5.

---

## New files to create

```
models/category.ts                        # flat model: _id, title, description, slug,
                                          #   parentId|null, path, depth, order
schemas/category.ts                       # Zod: CreateCategory, UpdateCategory,
                                          #   MoveCategory, CategoryNode
services/category.ts                      # listTree, createCategory, updateCategory,
                                          #   moveCategory, deleteCategory, rebuildPaths
app/api/categories/route.ts               # GET (tree) + POST
app/api/categories/[id]/route.ts          # PUT + DELETE
app/api/categories/[id]/move/route.ts     # PUT → move node (updates parentId + path subtree)
app/(dashboard)/categories/page.tsx       # tree editor UI (dnd-kit sortable tree)
scripts/migrate-categories.ts             # one-off: legacy tree doc → flat docs + oldId→newId map
test/api/categories.test.ts
test/services/category.test.ts            # subtree queries, path rebuild, move, cycles
```

---

## Out of scope

- Product → category reference rewrite (done in P5 once products are ported).
- The `oldId → newId` map file from the backfill script (`scripts/category-id-map.json`)
  must be committed to `scripts/` for P5 to consume.

---

## Reuse from legacy

- `server/models/category.js` → field names only (`title`, `description`). Recursive nesting is dropped.
- `server/controllers/category.js` → GET returns tree, PUT replaces tree. Both are rewritten.
- `client/src/views/Categories/*` + `client/src/components/Categories/*` (react-sortable-tree) →
  replicate the drag-and-drop tree UX using **dnd-kit** (not react-sortable-tree which is
  abandoned). Do not port the vendored react-sortable-tree source.

---

## Data model

```typescript
// models/category.ts
{
  _id: ObjectId,
  title: string (required),
  description: string,
  slug: string (unique, auto-derived from title),
  parentId: ObjectId | null,   // null = root-level
  path: string,                // materialized: "/parentSlug/mySlug/"
  depth: number,               // 0 = root
  order: number                // sibling sort order
}
```

**Path semantics:** `path` starts and ends with `/`. A root node `slug="hracky"` has `path="/hracky/"`.
Its child `slug="lego"` has `path="/hracky/lego/"`. Subtree query = `{ path: /^\/hracky\// }`.

### services/category.ts: key operations

- `listTree()` → returns all docs sorted by `path`, formatted as nested tree for UI.
- `createCategory(data)` → inserts, computes `slug` (diacritics-stripped, hyphenated), sets `path`
  from parent's `path` + own `slug`, sets `depth` from `path.split('/').length - 2`.
- `moveCategory(id, newParentId)` → updates `parentId`; rebuilds `path` + `depth` for the node
  AND all its descendants (atomic bulk write). Guard against circular ref (`newParentId` must not
  be within the subtree of `id`).
- `rebuildPaths()` → BFS from roots; recalculates all `path` + `depth`. Used by the backfill
  and as a repair tool.

### scripts/migrate-categories.ts

1. Load the single legacy `title:"kategorie"` document.
2. Walk its nested `children` recursively, assigning new `ObjectId`s.
3. Build a flat array of new Category docs + a `Map<oldId, newId>`.
4. Write flat docs to DB (upsert by generated slug to stay idempotent).
5. Persist the `oldId → newId` map to `scripts/category-id-map.json`.
6. Log stats. Safe to re-run (idempotent).

---

## Acceptance criteria

- [ ] `GET /api/categories` returns a nested tree structure.
- [ ] `POST /api/categories` creates a node; `path` and `depth` are correct.
- [ ] `PUT /api/categories/:id/move` with a valid `newParentId` updates `path`/`depth` of the
  node and all its descendants atomically.
- [ ] Moving a node to one of its own descendants returns 400 (cycle guard).
- [ ] `DELETE /api/categories/:id` with children returns 400 or cascades (define clearly in service).
- [ ] UI tree editor renders, supports drag-and-drop reorder, and calls the move endpoint.
- [ ] `scripts/migrate-categories.ts --dry-run` runs without DB writes and logs the planned ops.
- [ ] `scripts/category-id-map.json` is generated and committed to `scripts/`.
- [ ] Legacy proxy route for `/api/categories` is **removed**.
- [ ] `tsc --noEmit` → 0 errors.
- [ ] `npm run lint` → 0 errors.
- [ ] `npm run test` → all category tests green.

---

## Verify commands

```bash
npm run typecheck
npm run lint
npm run test -- test/api/categories test/services/category
```

---

## Shared-file changes needed (report to leader at merge)

- `app/(dashboard)/nav.config.ts`: add "Kategorie" nav entry under Settings group.
- `lib/rbac.ts`: add resource `'categories'`.
- `package.json`: add `dnd-kit` packages (`@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`).

---

## Done = all acceptance criteria checked + worker rules 1-7 satisfied.
