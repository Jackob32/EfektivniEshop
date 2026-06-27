# Phase 1 — Reusable Patterns + Settings + Props

**Status:** PLANNED  
**Wave:** B (solo, sequential — builds shared infra all later phases import)  
**Branch:** `feat/p1-patterns`  
**Depends on:** P0 (Next app + auth + db connection must exist)

---

## Objective

Build the **four shared patterns** (data-table, form, query layer, image upload) that every
subsequent phase will import — never again. Then prove them on the **Settings** and **Props**
domains (small, no dependencies), retiring those two legacy proxy routes.

This phase has outsized importance: the quality of these patterns determines the consistency
of the entire codebase. Do them right the first time.

---

## New files to create

```
# Shared pattern: data-table
components/data-table/index.tsx         # <DataTable> generic component
components/data-table/columns.ts        # column-def factory helpers
components/data-table/toolbar.tsx       # search + filter toolbar
components/data-table/pagination.tsx    # server-side pagination controls

# Shared pattern: form primitives
components/forms/field-input.tsx        # RHF-connected Input
components/forms/field-textarea.tsx
components/forms/field-select.tsx
components/forms/field-checkbox.tsx
components/forms/field-number.tsx
components/forms/form-section.tsx       # labeled section wrapper

# Shared pattern: query layer
lib/api-client.ts                       # typed fetch wrapper (replaces legacy MyFetch)
lib/query-keys.ts                       # queryKey factory (settings, props, ...)

# Shared pattern: image upload
app/api/upload/route.ts                 # POST → Vercel Blob, returns { url }
components/forms/field-image.tsx        # dropzone + preview using upload route

# Settings feature
models/settings.ts                      # Mongoose discriminator base + 4 sub-schemas
schemas/settings.ts                     # Zod schemas: GeneralSettings, InfoSettings,
                                        #   SocialSettings, DesignSettings + SettingsTable enum
services/settings.ts                    # getSettings(table), upsertSettings(table, data)
app/api/settings/[table]/route.ts       # GET + PUT; validates table enum, calls service
app/(dashboard)/settings/layout.tsx     # settings sub-nav
app/(dashboard)/settings/general/page.tsx
app/(dashboard)/settings/info/page.tsx
app/(dashboard)/settings/social/page.tsx
app/(dashboard)/settings/design/page.tsx

# Props (product attributes)
models/prop.ts
schemas/prop.ts
services/prop.ts                        # listProps, createProp, updateProp, deleteProp
app/api/props/route.ts                  # GET + POST
app/api/props/[id]/route.ts             # GET + PUT + DELETE
app/(dashboard)/settings/props/page.tsx

# Tests
test/api/settings.test.ts              # 200 / 400 / 401 / 403 per endpoint
test/api/props.test.ts
test/services/settings.test.ts
test/services/prop.test.ts
```

---

## Out of scope

- Discount, order, product, category, user, transport, payment, state domains.
- Full `models/user.ts` (only the minimal version from P0 exists).

---

## Reuse from legacy

- `server/models/settings/general.js`, `info.js`, `social.js`, `design.js` → field shapes only.
  **Do NOT reuse**: the dynamic `require()` dispatch, `models/settings/static.js` (dead dup).
- `server/controllers/settings.js` → read for business rules only; the implementation is
  rewritten with Zod validation + typed discriminators.
- `server/models/prop.js` + `server/controllers/prop.js` → port to TS.
- `client/src/views/Settings/*` → map screen layout to new pages (field names, sections).

---

## Implementation notes

### Settings: discriminators + closed enum (kills path-traversal)

```typescript
// schemas/settings.ts
export const SETTINGS_TABLES = ['general', 'info', 'social', 'design'] as const;
export type SettingsTable = typeof SETTINGS_TABLES[number];

// models/settings.ts
// Base schema with discriminatorKey: 'table'
// Sub-models: SettingsGeneral, SettingsInfo, SettingsSocial, SettingsDesign
// services/settings.ts: lookup map { general: SettingsGeneral, ... }
// NEVER use require() or dynamic model lookup from user input
```

### API route handler pattern (use for every resource from here on)

```typescript
// app/api/settings/[table]/route.ts
export async function GET(req, { params }) {
  const session = await auth(); // Auth.js
  if (!session) return apiError(401, 'Unauthorized');
  if (!can(session.user.role, 'read', 'settings')) return apiError(403, 'Forbidden');

  const table = SettingsTableSchema.safeParse(params.table);
  if (!table.success) return apiError(400, table.error);

  await connectDB();
  const data = await getSettings(table.data);
  return Response.json(data);
}
```

### Data-table component contract

```typescript
// components/data-table/index.tsx
// Props:
//   columns: ColumnDef<TData>[]
//   fetchUrl: string              // route handler URL; table calls it with ?page=&sort=&search=
//   onRowClick?: (row: TData) => void
//   actions?: { label, onClick }[]  // per-row action buttons
// Internals: TanStack Table, server-side pagination/sort/filter.
// Replaces: FilterTable, FilterableTable, react-bootstrap-table, react-filterable-table
```

### Money: NO float

Settings `general.fee` is a VAT percentage integer (e.g. 21 for 21%). Transport `price` and
product `price` are integers in haléř/cents (minor units). The `settings/general` form must
display and submit these as integers — add a Zod `.transform(v => Math.round(v))` coerce if
needed.

### Image upload (Vercel Blob)

`app/api/upload/route.ts` uses `@vercel/blob`'s `put()` — returns `{ url }`. The `field-image.tsx`
component shows a dropzone, uploads on selection, stores `url` in RHF field value. Do not store
Buffer in Mongo — only the URL string.

---

## Acceptance criteria

- [ ] `app/api/settings/[table]` GET + PUT work for all 4 tables (general/info/social/design).
- [ ] `app/api/props` CRUD works.
- [ ] Requesting `/api/settings/evil_path` returns 400 (not a server error or file read).
- [ ] Settings + props screens use `<DataTable>` and `<FieldInput>` (no Reactstrap, no redux-form).
- [ ] Legacy proxy routes for `/api/settings/*` and `/api/props` have been **removed** from
  `app/api/_legacy/[...path]/route.ts` (those paths must 404 on the legacy proxy now).
- [ ] `tsc --noEmit` → 0 errors.
- [ ] `npm run lint` → 0 errors.
- [ ] `npm run test` → `test/api/settings.test.ts` + `test/api/props.test.ts` green
  (200/400/401/403 for each endpoint), plus `test/services/*.test.ts` green.

---

## Verify commands

```bash
npm run typecheck
npm run lint
npm run test -- test/api/settings test/api/props test/services/settings test/services/prop
```

---

## Shared-file changes needed (report to leader at merge)

- `app/(dashboard)/nav.config.ts`: add settings nav group entries (General, Info, Social, Design, Props).
- `lib/rbac.ts`: add resource `'settings'` and `'props'` with role permissions.
- `package.json`: add `@vercel/blob`, `@tanstack/react-table`, `@tanstack/react-query`.

---

## Done = all acceptance criteria checked + worker rules 1-7 satisfied.
